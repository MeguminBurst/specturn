// src/cli.ts
import { readFileSync } from "node:fs";

// src/core.ts
function validate(input) {
  const o = input;
  if (!/^3\.[01]\./.test(o?.openapi) || !o.paths || typeof o.paths !== "object" || Array.isArray(o.paths))
    throw Error("\u8BF7\u9009\u62E9\u5305\u542B paths \u7684 OpenAPI 3.0 \u6216 3.1 JSON \u6587\u4EF6");
  return o;
}
var methods = ["get", "put", "post", "delete", "patch", "head", "options", "trace"];
var keys = (a = {}, b = {}) => Array.from(/* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)])).sort();
var prop = (obj, k) => obj && Object.hasOwn(obj, k) ? obj[k] : void 0;
function resolve(root, v) {
  const visited = /* @__PURE__ */ new Set();
  while (v?.$ref) {
    const key = v.$ref;
    if (!key.startsWith("#/") || visited.has(key) || visited.size >= 64) return void 0;
    visited.add(key);
    v = key.substring(2).split("/").reduce(
      (o, s) => prop(o, decodeURIComponent(s).replaceAll("~1", "/").replaceAll("~0", "~")),
      root
    );
  }
  return v;
}
var types = (o) => o.type == null ? [] : [.../* @__PURE__ */ new Set([...[o.type].flat(), ...o.nullable ? ["null"] : []])].sort();
var same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var sub = (x, y) => x.every((z) => y.some((q) => same(q, z)));
function compare(first, second) {
  const a = validate(first), b = validate(second), changes = [];
  let api = "GLOBAL", budget = 3e4;
  function add(rank, field, what, why, before, after) {
    if (changes.length >= 5e3) throw Error("\u5DEE\u5F02\u8FC7\u591A\uFF0C\u8BF7\u62C6\u5206\u63A5\u53E3\u6587\u4EF6");
    changes.push({ rank, field, api, what, why, before, after });
  }
  const manual = (field, x, y) => add("review", field, "\u9700\u8981\u4EBA\u5DE5\u786E\u8BA4", "\u8BF7\u6838\u5BF9\u5B9E\u9645\u670D\u52A1\u884C\u4E3A\u4E0E\u5BA2\u6237\u7AEF\u7684\u89E3\u6790\u65B9\u5F0F\u3002", x, y);
  function pair(x, y, f) {
    const p = resolve(a, x), q = resolve(b, y);
    if (!p || !q || [x, y].some(
      (z) => z?.$ref && Object.keys(z).some((k) => !["$ref", "description", "summary"].includes(k))
    )) {
      add(
        "review",
        f,
        "\u65E0\u6CD5\u5B8C\u6574\u5C55\u5F00\u5F15\u7528",
        "\u68C0\u67E5\u5916\u90E8\u5F15\u7528\u3001\u5F15\u7528\u5FAA\u73AF\u3001\u5E76\u5217\u7EA6\u675F\u6216\u5E03\u5C14 schema\u3002\u5DE5\u5177\u53EA\u8BFB\u53D6\u5F53\u524D\u6587\u4EF6\u3002",
        x,
        y
      );
      return;
    }
    return [p, q];
  }
  function schema(x, y, f, input, stack = []) {
    if (--budget < 0) throw Error("\u8D85\u8FC7 30,000 \u4E2A schema \u8282\u70B9\uFF0C\u8BF7\u62C6\u5206\u540E\u91CD\u8BD5");
    const both = pair(x, y, f);
    if (!both) return;
    const [u, v] = both;
    if (stack.some(([p, q]) => p === u && q === v)) return;
    if (stack.length > 64) {
      manual(f, x, y);
      return;
    }
    const child = (xx, yy, path) => schema(xx, yy, path, input, [...stack, both]);
    const classify = (risk, path, title, prev, next) => {
      const why = input ? "\u517C\u5BB9\u65E7\u5BA2\u6237\u7AEF\u63D0\u4EA4\u7684\u503C\uFF0C\u6216\u5148\u8FC1\u79FB\u6240\u6709\u8C03\u7528\u65B9\u518D\u6536\u7D27\u6821\u9A8C\u3002" : "\u7EF4\u6301\u539F\u54CD\u5E94\u4FDD\u8BC1\uFF0C\u6216\u5148\u8BA9\u65E7\u5BA2\u6237\u7AEF\u80FD\u5904\u7406\u65B0\u7684\u8FD4\u56DE\u503C\u3002";
      add(
        risk ? "break" : "info",
        path,
        title,
        risk ? why : "\u5F53\u524D\u53D8\u66F4\u65B9\u5411\u4FDD\u7559\u4E86\u5DF2\u6709\u7EA6\u5B9A\u3002\u4ECD\u53EF\u8865\u5145\u8FB9\u754C\u6D4B\u8BD5\u3002",
        prev,
        next
      );
    };
    if (["oneOf", "allOf", "anyOf", "not", "if", "prefixItems", "contains", "patternProperties"].some(
      (k) => u[k] !== void 0 || v[k] !== void 0
    )) {
      manual(f, u, v);
      return;
    }
    const old = types(u), now = types(v);
    const accepts = (t, s) => !s.length || !!t.length && t.every((k) => s.includes(k) || k === "integer" && s.includes("number"));
    if (!same(old, now))
      classify(
        input ? !accepts(old, now) : !accepts(now, old),
        f,
        "\u503C\u7C7B\u578B\u53D8\u66F4",
        old.length ? old : "\u4EFB\u610F",
        now.length ? now : "\u4EFB\u610F"
      );
    if ((u.enum || v.enum) && !(u.enum && v.enum && sub(u.enum, v.enum) && sub(v.enum, u.enum))) {
      const [src, dst] = input ? [u.enum, v.enum] : [v.enum, u.enum];
      classify(!!dst && (!src || !sub(src, dst)), f, "\u679A\u4E3E\u96C6\u5408\u53D8\u66F4", u.enum, v.enum);
    }
    for (const key of ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems"]) {
      const lo = key.startsWith("min"), fallback = lo ? -Infinity : Infinity;
      const x1 = u[key] ?? fallback, y1 = v[key] ?? fallback;
      if (x1 !== y1)
        classify(lo === input ? x1 < y1 : x1 > y1, f + "." + key, "\u8FB9\u754C\u6761\u4EF6\u53D8\u66F4", u[key], v[key]);
    }
    for (const key of [
      "pattern",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "format",
      "uniqueItems",
      "multipleOf",
      "const",
      "readOnly",
      "writeOnly",
      "additionalProperties",
      "discriminator"
    ]) {
      if (!same(u[key], v[key])) manual(f + "." + key, u[key], v[key]);
    }
    if (u.items !== void 0 || v.items !== void 0) child(u.items ?? {}, v.items ?? {}, f + "[]");
    const left = u.properties ?? {}, right = v.properties ?? {};
    for (const k of /* @__PURE__ */ new Set([
      ...keys(left, right),
      ...u.required ?? [],
      ...v.required ?? []
    ])) {
      const oldReq = !!u.required?.includes(k), newReq = !!v.required?.includes(k), path = f + "." + k;
      const l = prop(left, k), r = prop(right, k);
      if ((input ? "readOnly" : "writeOnly") in (r || l || {}) && (r || l)[input ? "readOnly" : "writeOnly"]) {
        if (!same(l, r)) manual(path, l, r);
        continue;
      }
      if (oldReq !== newReq)
        classify(
          input ? newReq : oldReq,
          path,
          newReq ? "\u5B57\u6BB5\u6539\u4E3A\u5FC5\u586B" : "\u64A4\u9500\u5FC5\u586B\u4FDD\u8BC1",
          oldReq ? "\u5FC5\u586B" : l ? "\u53EF\u9009" : "\u672A\u58F0\u660E",
          newReq ? "\u5FC5\u586B" : r ? "\u53EF\u9009" : "\u672A\u58F0\u660E"
        );
      if (l !== void 0 && r !== void 0) child(l, r, path);
      else if (oldReq === newReq) {
        if (l !== void 0)
          add(
            input && v.additionalProperties !== false ? "review" : input ? "break" : "review",
            path,
            "\u79FB\u9664\u5B57\u6BB5",
            "\u6838\u5BF9\u672A\u77E5\u5B57\u6BB5\u5904\u7406\u548C\u524D\u7AEF\u662F\u5426\u4F9D\u8D56\u8FD9\u4E2A\u503C\u3002",
            l
          );
        else if (r !== void 0)
          add(oldReq ? "review" : "info", path, "\u65B0\u589E\u5B57\u6BB5", "\u786E\u8BA4\u8C03\u7528\u65B9\u5141\u8BB8\u6269\u5C55\u5C5E\u6027\u3002", void 0, r);
      }
    }
  }
  function body(x, y, f, input) {
    const both = pair(x, y, f);
    if (!both) return;
    const [p, q] = both;
    if (input && !p.required && q.required)
      add("break", f, "\u8BF7\u6C42\u4F53\u53D8\u4E3A\u5FC5\u586B", "\u4FDD\u7559\u65E0\u8BF7\u6C42\u4F53\u8C03\u7528\u7684\u9ED8\u8BA4\u884C\u4E3A\u3002", false, true);
    for (const mime of keys(p.content, q.content)) {
      const l = prop(p.content, mime), r = prop(q.content, mime), path = f + " " + mime;
      if (!l || !r)
        add(
          !r ? "break" : input ? "info" : "review",
          path,
          !r ? "\u79FB\u9664\u5A92\u4F53\u7C7B\u578B" : "\u65B0\u589E\u5A92\u4F53\u7C7B\u578B",
          "\u68C0\u67E5 Accept \u4E0E Content-Type \u534F\u5546\u3002",
          l,
          r
        );
      else schema(l.schema ?? {}, r.schema ?? {}, path, input);
    }
  }
  const endpoints = /* @__PURE__ */ new Set();
  for (const path of keys(a.paths, b.paths)) {
    if (!path.startsWith("/")) continue;
    api = path;
    const paths = pair(prop(a.paths, path) ?? {}, prop(b.paths, path) ?? {}, path);
    if (!paths) continue;
    const [p, q] = paths;
    for (const m of methods) {
      let params2 = function(root, item, op) {
        const out = /* @__PURE__ */ new Map();
        for (const ref of [...item.parameters ?? [], ...op.parameters ?? []]) {
          const param = resolve(root, ref);
          if (!param) {
            manual("parameter", ref, void 0);
            continue;
          }
          out.set(
            param.in + "." + (param.in === "header" ? String(param.name).toLowerCase() : param.name),
            param
          );
        }
        return out;
      };
      var params = params2;
      const x = p[m], y = q[m];
      if (!x && !y) continue;
      api = m.toUpperCase() + " " + path;
      endpoints.add(api);
      if (!x || !y) {
        add(
          !y ? "break" : "info",
          "operation",
          !y ? "\u79FB\u9664\u63A5\u53E3" : "\u65B0\u589E\u63A5\u53E3",
          !y ? "\u5148\u6807\u8BB0\u5E9F\u5F03\u5E76\u4FDD\u7559\u8FC7\u6E21\u671F\uFF0C\u8DDF\u8E2A\u8C03\u7528\u91CF\u3002" : "\u4E3A\u65B0\u63A5\u53E3\u6DFB\u52A0\u793A\u4F8B\u4E0E\u6743\u9650\u6D4B\u8BD5\u3002",
          x?.operationId ?? (x ? api : void 0),
          y?.operationId ?? (y ? api : void 0)
        );
        continue;
      }
      if (!same(x.security ?? a.security, y.security ?? b.security))
        manual("security", x.security ?? a.security, y.security ?? b.security);
      const lp = params2(a, p, x), rp = params2(b, q, y);
      for (const k of /* @__PURE__ */ new Set([...lp.keys(), ...rp.keys()])) {
        const l = lp.get(k), r = rp.get(k);
        if (!r) add("review", k, "\u79FB\u9664\u8BF7\u6C42\u53C2\u6570", "\u6838\u5BF9\u65E7\u8BF7\u6C42\u7684\u5904\u7406\u884C\u4E3A\u3002", l);
        else if (!l?.required && r.required)
          add(
            "break",
            k,
            "\u8BF7\u6C42\u53C2\u6570\u53D8\u4E3A\u5FC5\u586B",
            "\u5141\u8BB8\u53C2\u6570\u7F3A\u7701\u5E76\u63D0\u4F9B\u9ED8\u8BA4\u503C\u3002",
            l ? "\u53EF\u9009" : "\u672A\u58F0\u660E",
            "\u5FC5\u586B"
          );
        else if (!l || l.required && !r.required)
          add("info", k, "\u5141\u8BB8\u53EF\u9009\u53C2\u6570", "\u4FDD\u7559\u9ED8\u8BA4\u884C\u4E3A\u3002", l ? "\u5FC5\u586B" : "\u672A\u58F0\u660E", "\u53EF\u9009");
        if (l && r) schema(l.schema ?? {}, r.schema ?? {}, k, true);
      }
      if (x.requestBody && !y.requestBody) manual("body", x.requestBody, void 0);
      else if (y.requestBody) body(x.requestBody ?? {}, y.requestBody, "body", true);
      for (const status of keys(x.responses, y.responses)) {
        const l = prop(x.responses, status), r = prop(y.responses, status);
        if (!l || !r)
          add(
            !r && status.startsWith("2") ? "break" : "review",
            "response " + status,
            !r ? "\u79FB\u9664\u54CD\u5E94\u72B6\u6001" : "\u65B0\u589E\u54CD\u5E94\u72B6\u6001",
            "\u786E\u8BA4\u8C03\u7528\u65B9\u80FD\u5904\u7406\u65B0\u7684\u72B6\u6001\u5206\u652F\u3002",
            l?.description,
            r?.description
          );
        else body(l, r, "response " + status, false);
      }
    }
  }
  const weight = { break: 0, review: 1, info: 2 };
  return { total: endpoints.size, changes: changes.sort((x, y) => weight[x.rank] - weight[y.rank]) };
}
var label = { break: "\u4E0D\u517C\u5BB9", review: "\u5F85\u786E\u8BA4", info: "\u63D0\u793A" };
function markdown(report) {
  const esc = (s) => s.replace(/[|<>\r\n`]/g, " ");
  return [
    "# SpecTurn",
    "",
    report.total + " \u4E2A\u63A5\u53E3 \xB7 " + report.changes.length + " \u9879\u53D8\u5316",
    "",
    "| \u7EA7\u522B | \u63A5\u53E3 | \u4F4D\u7F6E | \u53D8\u66F4 | \u5EFA\u8BAE |",
    "|---|---|---|---|---|",
    ...report.changes.map((c) => [label[c.rank], c.api, c.field, c.what, c.why].map(esc).join(" | "))
  ].join("\n") + "\n";
}

// src/cli.ts
var args = process.argv.slice(2);
if (args.includes("--help"))
  console.log("node dist/specturn.mjs BASE.json NEXT.json [--json] [--check | --strict]");
else
  try {
    const [left, right, ...flags] = args;
    if (!right || flags.some((f) => !["--json", "--check", "--strict"].includes(f)))
      throw Error("\u53C2\u6570\u9519\u8BEF\uFF0C\u4F7F\u7528 --help \u67E5\u770B\u7528\u6CD5");
    const parse = (file) => JSON.parse(readFileSync(file, "utf8"));
    const report = compare(parse(left), parse(right));
    console.log(flags.includes("--json") ? JSON.stringify(report, null, 2) : markdown(report));
    if (flags.includes("--strict") && report.changes.some((c) => c.rank !== "info") || flags.includes("--check") && report.changes.some((c) => c.rank === "break"))
      process.exitCode = 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
