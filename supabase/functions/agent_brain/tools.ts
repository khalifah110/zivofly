// Google Sheets / Calendar tools for agent_brain. Same behaviour as zivofy_ai's tools
// (copied, so zivofy_ai itself is never changed). The actual work is done by google_workspace.

const GOOGLE_TOOL_KEYS = [
  "sheets.read", "sheets.lookup", "sheets.append_row", "sheets.update_row",
  "calendar.check_availability", "calendar.list_events", "calendar.create_event", "calendar.update_event", "calendar.delete_event",
];

const rows = { type: "array", items: { type: "array", items: { type: ["string", "number", "boolean", "null"] } } };
const BASE_SCHEMAS: Record<string, any> = {
  "sheets.read": { type: "object", properties: { tab: { type: "string" }, range: { type: "string" } }, required: ["tab"], additionalProperties: false },
  "sheets.lookup": { type: "object", properties: { tab: { type: "string" }, range: { type: "string" }, query: { type: "string" }, column_index: { type: "integer" } }, required: ["tab", "query"], additionalProperties: false },
  "sheets.append_row": { type: "object", properties: { tab: { type: "string" }, values: rows }, required: ["tab", "values"], additionalProperties: false },
  "sheets.update_row": { type: "object", properties: { tab: { type: "string" }, range: { type: "string" }, values: rows }, required: ["tab", "range", "values"], additionalProperties: false },
  "calendar.check_availability": { type: "object", properties: { time_min: { type: "string", description: "Window start, local time ISO 8601 without offset, e.g. 2027-01-10T09:00:00" }, time_max: { type: "string", description: "Window end, same format" }, duration_minutes: { type: "integer", description: "Length of the appointment in minutes" }, day_start: { type: "string", description: "Earliest hour, HH:mm, e.g. 09:00" }, day_end: { type: "string", description: "Latest hour, HH:mm, e.g. 17:00" }, exclude_weekends: { type: "boolean" }, time_zone: { type: "string", description: "IANA zone, only if the customer named one" } }, required: ["time_min", "time_max"], additionalProperties: false },
  "calendar.list_events": { type: "object", properties: { time_min: { type: "string" }, time_max: { type: "string" }, query: { type: "string", description: "Words to find, e.g. the customer's name" }, max_results: { type: "integer" } }, required: ["time_min", "time_max"], additionalProperties: false },
  "calendar.create_event": { type: "object", properties: { summary: { type: "string", description: "Title, e.g. Consultation - customer name" }, description: { type: "string", description: "Customer name, contact and what the meeting is about" }, location: { type: "string" }, start_time: { type: "string", description: "Local time ISO 8601 without offset, e.g. 2027-01-10T10:00:00" }, end_time: { type: "string", description: "Same format as start_time" }, time_zone: { type: "string", description: "IANA zone, only if the customer named one" }, attendees: { type: "array", items: { type: "string" }, description: "Customer email addresses, only if the customer gave one" } }, required: ["summary", "start_time", "end_time"], additionalProperties: false },
  "calendar.update_event": { type: "object", properties: { event_id: { type: "string" }, summary: { type: "string" }, description: { type: "string" }, location: { type: "string" }, start_time: { type: "string" }, end_time: { type: "string" }, time_zone: { type: "string" }, attendees: { type: "array", items: { type: "string" } } }, required: ["event_id"], additionalProperties: false },
  "calendar.delete_event": { type: "object", properties: { event_id: { type: "string" } }, required: ["event_id"], additionalProperties: false },
};
const BASE_DESCRIPTIONS: Record<string, string> = {
  "sheets.read": "Read all rows of a selected Google Sheet tab. Row 1 holds the column names.",
  "sheets.lookup": "Find rows in a selected Google Sheet tab that contain all the words in query (for example a product name). Returns the column names and matching rows with their row_number. If a row has an image link column, you can share that link with the customer.",
  "sheets.append_row": "Add a new row at the bottom of a selected tab, for example a new order. Put values in the same order as the tab's columns (read or look up the tab first if you do not know them).",
  "sheets.update_row": "Change an existing row. Use range like A5:F5 for row 5 (row_number from lookup) and values in column order.",
  "calendar.check_availability": "Find open appointment times on the business calendar between time_min and time_max.",
  "calendar.list_events": "List booked events between time_min and time_max, for example to find a customer's existing booking.",
  "calendar.create_event": "Book an appointment on the business calendar. Only call after the customer has confirmed the exact time.",
  "calendar.update_event": "Move or change an existing booking (event_id from list_events).",
  "calendar.delete_event": "Cancel an existing booking (event_id from list_events). Only after the customer confirms.",
};

export interface AgentTools {
  definitions: any[];
  execute: (name: string, args: any) => Promise<any>;
}

/** Loads the Google tools this agent may use. Webhook and phone calls have no signed-in user, so the server key is passed on. */
export async function loadAgentTools(
  admin: any,
  opts: { workspaceId: string; agentId: string; supabaseUrl: string; serviceRoleKey: string; userToken: string | null; anonKey: string | null },
): Promise<AgentTools> {
  const { workspaceId, agentId } = opts;
  const { data: configs } = await admin.from("agent_tool_configs").select("tool_key,enabled,integration_connection_id,configuration")
    .eq("workspace_id", workspaceId).eq("agent_id", agentId).in("tool_key", GOOGLE_TOOL_KEYS);
  const connectionIds = [...new Set((configs || []).map((x: any) => x.integration_connection_id).filter((x: any) => typeof x === "string" && x))];
  const { data: connections } = connectionIds.length
    ? await admin.from("integration_connections").select("id,provider_key,status").eq("workspace_id", workspaceId).eq("status", "connected").in("id", connectionIds)
    : { data: [] };
  const valid = new Map((connections || []).map((x: any) => [x.id, x.provider_key]));
  const { data: registry } = await admin.from("integration_tools").select("tool_key,is_enabled").in("tool_key", GOOGLE_TOOL_KEYS);
  const enabled = new Set((registry || []).filter((x: any) => x.is_enabled).map((x: any) => x.tool_key));

  const available = new Set<string>((configs || []).filter((x: any) => {
    const provider = x.tool_key.startsWith("sheets.") ? "google_sheets_service" : "google_calendar";
    return x.enabled === true && typeof x.integration_connection_id === "string" && valid.get(x.integration_connection_id) === provider &&
      (!x.tool_key.startsWith("sheets.") || (x.configuration?.selected_resource_id && Array.isArray(x.configuration?.selected_tabs) && x.configuration.selected_tabs.length > 0));
  }).map((x: any) => x.tool_key));

  const schemas: Record<string, any> = { ...BASE_SCHEMAS };
  const descriptions: Record<string, string> = { ...BASE_DESCRIPTIONS };
  for (const cfg of (configs || []) as any[]) {
    if (!cfg?.tool_key?.startsWith("sheets.") || !schemas[cfg.tool_key]) continue;
    const tabs = (Array.isArray(cfg.configuration?.selected_tabs) ? cfg.configuration.selected_tabs : []).map((t: any) => String(t?.title || "")).filter(Boolean);
    if (!tabs.length) continue;
    const sheet = typeof cfg.configuration?.spreadsheet_title === "string" ? cfg.configuration.spreadsheet_title : "the connected spreadsheet";
    schemas[cfg.tool_key] = { ...schemas[cfg.tool_key], properties: { ...schemas[cfg.tool_key].properties, tab: { type: "string", enum: tabs, description: `Tab of "${sheet}". Allowed: ${tabs.join(", ")}` } } };
    descriptions[cfg.tool_key] = `${descriptions[cfg.tool_key] || ""} Spreadsheet "${sheet}" tabs: ${tabs.join(", ")}.`;
  }

  const keys = [...available].filter((k) => enabled.has(k) && schemas[k]);
  const byName = new Map(keys.map((k) => [k.replaceAll(".", "_"), k]));
  const definitions = keys.map((k) => ({ type: "function", name: k.replaceAll(".", "_"), description: descriptions[k], parameters: schemas[k] }));

  const execute = async (name: string, args: any) => {
    const toolKey = byName.get(name);
    if (!toolKey) return { success: false, error: "Unknown integration tool." };
    const headers: Record<string, string> = opts.userToken
      ? { "Content-Type": "application/json", Authorization: `Bearer ${opts.userToken}`, apikey: opts.anonKey || "" }
      : { "Content-Type": "application/json", Authorization: `Bearer ${opts.serviceRoleKey}`, apikey: opts.serviceRoleKey, "x-zivofly-internal-key": opts.serviceRoleKey };
    const res = await fetch(`${opts.supabaseUrl}/functions/v1/google_workspace`, {
      method: "POST", headers,
      body: JSON.stringify({ action: "execute_agent_tool", workspace_id: workspaceId, agent_id: agentId, tool_key: toolKey, arguments: args }),
    });
    const data = await res.json().catch(() => ({ success: false, error: "Google tool returned an invalid response." }));
    return res.ok ? data : { success: false, error: data.error || "Google tool execution failed." };
  };

  return { definitions, execute };
}
