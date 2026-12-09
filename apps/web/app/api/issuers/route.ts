import { proxy } from "@/lib/proxy";
import { parseIssuers } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = () => proxy("/v1/issuers", parseIssuers);
