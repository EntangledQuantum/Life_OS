/**
 * Where the fifty-six went.
 *
 * An agent that learned this server before the collapse — or one working from
 * a cached tool list, or a hand-written script, or a half-remembered name —
 * will call `lifeos_complete_habit` and get back whatever we say here. That
 * reply is the entire upgrade path, so it has to be enough on its own: the
 * name that is gone, the version it went in, and the exact call that replaces
 * it, written out as an argument object rather than described.
 *
 * **Deliberately absent from `tools/list`.** Fifty-six aliases in the table
 * would cost the tokens the collapse was for, and a client would offer the old
 * names as though they still worked. They exist only as the answer to a call
 * that has already been made, where they cost nothing until something is
 * wrong.
 *
 * **Data, not a switch.** A `switch` over fifty-six cases is fifty-six places
 * to forget one, and nothing to check it against. As a table it can be —
 * and is — asserted complete: the test walks the names this server used to
 * publish and fails if any of them has no entry, or names a replacement that
 * is not a real tool.
 */
import { MCP_SERVER_VERSION } from "./version.js";
import { TOOL_NAMES } from "./tools.js";

/**
 * Old name to the call that replaces it.
 *
 * The right-hand side is a tool name and the arguments to give it, so the
 * error message can be read and acted on in one step rather than sending the
 * reader to a document.
 */
export const RETIRED_TOOLS: Record<string, { tool: string; args: string }> = {
  /* ------------------------------------------------- the day, five ways */
  lifeos_get_day: { tool: "lifeos_day", args: `{"date": "YYYY-MM-DD"}` },
  lifeos_get_today: { tool: "lifeos_day", args: `{}` },
  lifeos_get_agenda: { tool: "lifeos_day", args: `{"sections": ["agenda"]}` },
  lifeos_get_pulse: { tool: "lifeos_day", args: `{"sections": ["pulse"]}` },
  lifeos_get_vs_yesterday: {
    tool: "lifeos_day",
    args: `{"sections": ["vsYesterday"]}`,
  },

  /* ------------------------------------------------------ the reads */
  lifeos_get_range: {
    tool: "lifeos_query",
    args: `{"entity": "range", "days": 7}`,
  },
  lifeos_search_history: {
    tool: "lifeos_query",
    args: `{"entity": "history", "query": "..."}`,
  },
  lifeos_list_tasks: { tool: "lifeos_query", args: `{"entity": "tasks"}` },
  lifeos_current_tasks: {
    tool: "lifeos_query",
    args: `{"entity": "tasks", "scope": "current"}`,
  },
  lifeos_due_tasks: {
    tool: "lifeos_query",
    args: `{"entity": "tasks", "scope": "due"}`,
  },
  lifeos_get_workload: { tool: "lifeos_query", args: `{"entity": "workload"}` },
  lifeos_list_habits: { tool: "lifeos_query", args: `{"entity": "habits"}` },
  lifeos_list_goals: { tool: "lifeos_query", args: `{"entity": "goals"}` },
  lifeos_list_properties: {
    tool: "lifeos_query",
    args: `{"entity": "properties"}`,
  },
  lifeos_list_achievements: {
    tool: "lifeos_query",
    args: `{"entity": "achievements"}`,
  },
  lifeos_list_webhook_targets: {
    tool: "lifeos_query",
    args: `{"entity": "webhook_targets"}`,
  },
  lifeos_list_webhook_deliveries: {
    tool: "lifeos_query",
    args: `{"entity": "webhook_deliveries"}`,
  },
  lifeos_get_settings: { tool: "lifeos_query", args: `{"entity": "settings"}` },
  lifeos_get_xp_model: { tool: "lifeos_query", args: `{"entity": "xp_model"}` },
  lifeos_get_capabilities: {
    tool: "lifeos_query",
    args: `{"entity": "capabilities"}`,
  },
  lifeos_list_backups: { tool: "lifeos_query", args: `{"entity": "backups"}` },
  lifeos_export_json: { tool: "lifeos_query", args: `{"entity": "export"}` },

  /*
   * The one whose answer moved rather than its shape. The condition language
   * and its worked examples are prose, so they are in the Life OS skill now;
   * only the live property list was data, and that is a query.
   */
  lifeos_get_goal_syntax: {
    tool: "lifeos_query",
    args: `{"entity": "properties"} — and read the "Goal conditions" section of the Life OS skill for the language itself, which is no longer a tool call`,
  },

  /* ------------------------------------------------- the everyday writes */
  lifeos_complete_task: {
    tool: "lifeos_do",
    args: `{"action": "complete", "kind": "task", "id": "..."} (or "name" instead of "id")`,
  },
  lifeos_dismiss_task: {
    tool: "lifeos_do",
    args: `{"action": "dismiss", "kind": "task", "id": "..."}`,
  },
  lifeos_complete_habit: {
    tool: "lifeos_do",
    args: `{"action": "complete", "kind": "habit", "id": "..."} (or "name" instead of "id")`,
  },
  lifeos_log_study: {
    tool: "lifeos_do",
    args: `{"action": "log_study", "title": "...", "durationMinutes": 30}`,
  },
  lifeos_mark_task_notified: {
    tool: "lifeos_do",
    args: `{"action": "mark_notified", "kind": "task", "id": "..."}`,
  },

  /* ------------------------------------------------------------ the CRUD */
  lifeos_create_task: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "task.create", "title": "..."}]}`,
  },
  lifeos_bulk_create_tasks: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "task.create", ...}, ...], "onError": "skip"} — one op per task. "skip" keeps the old behaviour of letting good entries through; the default now refuses the whole batch`,
  },
  lifeos_update_task: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "task.update", "id": "...", ...}]}`,
  },
  lifeos_delete_task: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "task.delete", "id": "..."}]}`,
  },
  lifeos_bulk_dismiss_tasks: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "task.bulk_dismiss", "untimedOnly": true, "confirm": false}]}`,
  },
  lifeos_create_habit: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "habit.create", "name": "..."}]}`,
  },
  lifeos_update_habit: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "habit.update", "id": "...", ...}]}`,
  },
  lifeos_delete_habit: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "habit.delete", "id": "..."}]}`,
  },
  lifeos_set_habit_theme: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "habit.update", "id": "...", "emoji": "...", "themeColor": "...", "themeGraphic": "..."}]} — the theme is just habit fields`,
  },
  lifeos_create_goal: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "goal.create", "title": "...", "condition": {...}}]}`,
  },
  lifeos_update_goal: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "goal.update", "id": "...", ...}]}`,
  },
  lifeos_delete_goal: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "goal.delete", "id": "..."}]}`,
  },
  lifeos_evaluate_goals: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "goal.evaluate"}]}`,
  },
  lifeos_define_property: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "property.define", "key": "books_read", "label": "Books finished"}]}`,
  },
  lifeos_set_property: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "property.set", "key": "...", "value": 0}]}`,
  },
  lifeos_increment_property: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "property.increment", "key": "...", "by": 1}]}`,
  },
  lifeos_delete_property: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "property.delete", "key": "..."}]}`,
  },
  lifeos_add_webhook_target: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "webhook.create", "name": "...", "url": "...", "preset": "hermes", "secret": "..."}]}`,
  },
  lifeos_update_webhook_target: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "webhook.update", "id": "...", ...}]}`,
  },
  lifeos_delete_webhook_target: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "webhook.delete", "id": "..."}]}`,
  },
  lifeos_test_webhook_target: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "webhook.test", "id": "..."}]}`,
  },
  lifeos_create_achievement: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "achievement.create", "key": "...", "title": "...", "description": "..."}]}`,
  },
  lifeos_inject_quest: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "quest.inject", "title": "..."}]}`,
  },
  lifeos_update_settings: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "settings.update", "dayResetTime": "04:00", ...}]}`,
  },
  lifeos_update_xp_rules: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "xp.update_rules", "dailyXpTarget": 100}]}`,
  },
  lifeos_rebalance_xp: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "xp.rebalance"}]}`,
  },
  lifeos_backup_now: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "backup.now"}]}`,
  },
  lifeos_setup_instance: {
    tool: "lifeos_apply",
    args: `{"ops": [{"op": "setup.instance", "habits": [...], "dailyXpTarget": 100}]}`,
  },
};

/**
 * The sentence a caller on an old name gets.
 *
 * One line, and it contains everything needed to make the call again
 * correctly. The version comes from the constant rather than being typed in,
 * so these cannot go stale the next time it moves.
 */
export function retirementError(name: string): string | null {
  const moved = RETIRED_TOOLS[name];
  if (!moved) return null;
  return (
    `\`${name}\` was retired in ${MCP_SERVER_VERSION}; use \`${moved.tool}\` with ` +
    `${moved.args}. This server now has ${TOOL_NAMES.length} tools: ` +
    `${TOOL_NAMES.join(", ")}. Call tools/list for their schemas.`
  );
}

/**
 * An unknown name that is not a retired one — most likely a typo, so the five
 * real names are worth more than a bare refusal.
 */
export function unknownToolError(name: string): string {
  return (
    `Unknown tool: \`${name}\`. This server has ${TOOL_NAMES.length} tools: ` +
    `${TOOL_NAMES.join(", ")}.`
  );
}
