"""Bounded agent loop: optional tool phase, then one structured final answer.

Every model call reserves budget first and emits ``model.completed``; every tool call goes
through the registry's policy gate and emits ``tool.started``/``tool.completed``.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any

from pydantic import BaseModel, ValidationError

from aegis.agents.schemas import response_schema
from aegis.harness.providers import Message, ModelRequest, ModelResponse
from aegis.tools.registry import ToolContext, ToolResult

if TYPE_CHECKING:
    from aegis.runs.services import RunServices

MAX_TOOL_STEPS = 3
MAX_CALLS_PER_STEP = 4


class AgentError(RuntimeError):
    """The agent could not produce a valid structured answer (fails the run, never guessed)."""


def _call_model(
    services: RunServices, request: ModelRequest, *, role: str, branch: str | None, call_id: str
) -> ModelResponse:
    services.budget.reserve_call()
    response = services.provider.complete(request)
    services.budget.record(response.usage)
    services.emit(
        "model.completed",
        {
            "call_id": call_id,
            "role": role,
            "branch": branch,
            "provider": response.provider,
            "model": response.model,
            "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens,
            "cost_usd": None if response.usage.cost_usd is None else str(response.usage.cost_usd),
            "duration_ms": response.duration_ms,
            "fixture_id": response.fixture_id,
            "budget": services.budget.snapshot(),
        },
    )
    return response


def _summary(data: dict[str, Any] | None) -> str:
    if not data:
        return ""
    periods = data.get("periods")
    if isinstance(periods, list):
        return f"{len(periods)} period(s)"
    return ", ".join(sorted(data))[:120]


def run_agent[T: BaseModel](
    services: RunServices,
    *,
    role: str,
    task: str,
    system_tools: str,
    system_final: str,
    user_text: str,
    output: type[T],
    branch: str | None = None,
    use_tools: bool = True,
) -> tuple[T, list[dict[str, Any]]]:
    """Returns the validated output and the ok tool results (for calculation lookups)."""
    messages: list[Message] = [Message(role="user", text=user_text)]
    tool_results: list[dict[str, Any]] = []
    prefix = f"{task}-{branch.lower()}" if branch else task
    ctx = ToolContext(
        run_id=services.run.run_id,
        role=role,  # type: ignore[arg-type]
        as_of=services.run.as_of,
        deadline=services.budget.deadline_monotonic(),
        issuer_ids=(branch,) if branch else services.run.issuer_ids,
    )
    declarations = services.tools.declarations(ctx.role) if use_tools else ()

    for step in range(MAX_TOOL_STEPS if declarations else 0):
        response = _call_model(
            services,
            ModelRequest(
                task=task, system=system_tools, messages=tuple(messages), tools=declarations
            ),
            role=role,
            branch=branch,
            call_id=f"{prefix}-m{step}",
        )
        if not response.tool_calls:
            if response.text:
                messages.append(Message(role="model", text=response.text))
            break
        messages.append(Message(role="model", tool_calls=response.tool_calls))
        round_ok = True
        for index, call in enumerate(response.tool_calls):
            call_id = f"{prefix}-t{step}-{index}"
            services.emit(
                "tool.started",
                {
                    "call_id": call_id,
                    "tool": call.name,
                    "args": call.args,
                    "role": role,
                    "branch": branch,
                },
            )
            result = (
                services.tools.invoke(call, ctx)
                if index < MAX_CALLS_PER_STEP
                else ToolResult(
                    call_id=call.id,
                    tool=call.name,
                    status="rejected",
                    error=f"at most {MAX_CALLS_PER_STEP} tool calls per turn",
                )
            )
            services.emit(
                "tool.completed",
                {
                    "call_id": call_id,
                    "tool": call.name,
                    "status": result.status,
                    "duration_ms": result.duration_ms,
                    "calculation_ids": list(result.calculation_ids),
                    "evidence_ids": list(result.evidence_ids),
                    "warnings": list(result.warnings),
                    "error": result.error,
                    "summary": _summary(result.data),
                    "branch": branch,
                },
            )
            payload = result.model_dump(mode="json", exclude={"duration_ms"})  # stable fixture keys
            if result.status == "ok":
                tool_results.append(payload)
            round_ok = round_ok and result.status == "ok"
            messages.append(
                Message(role="tool", tool_call_id=call.id, tool_name=call.name, tool_result=payload)
            )
        if round_ok:
            break  # data gathered: go straight to the structured answer (saves a model call)

    if messages[-1].role == "model":
        messages.append(
            Message(
                role="user",
                text=(
                    "Return the final structured JSON output now using only the "
                    "gathered tool results."
                ),
            )
        )

    schema = response_schema(output)
    final = _call_model(
        services,
        ModelRequest(
            task=f"{task}-final",
            system=system_final,
            messages=tuple(messages),
            response_schema=schema,
        ),
        role=role,
        branch=branch,
        call_id=f"{prefix}-final",
    )
    try:
        parsed = output.model_validate(json.loads(final.text or ""))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise AgentError(f"{task}: invalid structured output: {str(exc)[:300]}") from exc
    return parsed, tool_results
