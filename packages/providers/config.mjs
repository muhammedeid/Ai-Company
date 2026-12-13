const RUNNERS = new Set(["opencode", "antigravity", "claude"]);
const FIELDS = new Set(["runner", "model", "selection"]);
const LABEL = /^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,79}$/;
const OPENCODE_MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}\/[A-Za-z0-9][A-Za-z0-9._:-]{0,39}$/;

function plainDataObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Reflect.ownKeys(value).every((key) =>
    typeof key === "string" &&
    Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), "value"));
}

function validModel(runner, model) {
  if (typeof model !== "string" || model !== model.trim() ||
      model.length === 0 || model.length > 80 || /[\r\n\0]/.test(model)) return false;
  return runner === "opencode" ? OPENCODE_MODEL.test(model) : LABEL.test(model);
}

export function validateRoutes(routes) {
  if (!plainDataObject(routes)) return [];

  return Object.entries(routes).map(([id, route]) => {
    const result = { id, status: "invalid" };
    if (!plainDataObject(route)) return result;
    const keys = Reflect.ownKeys(route);
    if (keys.some((key) => typeof key !== "string" || !FIELDS.has(key)) ||
        !Object.hasOwn(route, "runner") || !RUNNERS.has(route.runner) ||
        (Object.hasOwn(route, "selection") &&
          (typeof route.selection !== "string" ||
           route.selection !== route.selection.trim() ||
           route.selection.length === 0 || route.selection.length > 120 ||
           /[\r\n\0]/.test(route.selection)))) return result;

    if (!Object.hasOwn(route, "model") || route.model === null) {
      result.status = "unconfigured";
      return result;
    }
    if (!validModel(route.runner, route.model)) return result;

    result.status = "configured";
    result.model = route.model;
    return result;
  });
}
