import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CircleDot,
  Copy,
  Crosshair,
  Download,
  FileJson,
  ImagePlus,
  Languages,
  Loader2,
  MousePointer2,
  Plus,
  RotateCcw,
  ScanSearch,
  ScanText,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";

const emptyStation = {
  Id: 1,
  Name: "",
  Code: "",
  MapX: 0,
  MapY: 0,
  ShowX: 0,
  ShowY: 0,
  BindMode: "center",
};

function roundCoord(value) {
  return Math.round(Number(value) || 0);
}

function normalizeBindMode(value) {
  return value === "free" ? "free" : "center";
}

function toStation(input, index) {
  const id = Number(input.Id || input.id || index + 1);
  return {
    Id: id,
    Name: input.Name || input.name || "",
    Code: input.Code == null ? "" : String(input.Code),
    MapX: roundCoord(input.MapX ?? input.mapX ?? input.x ?? 0),
    MapY: roundCoord(input.MapY ?? input.mapY ?? input.y ?? 0),
    ShowX: roundCoord(input.ShowX ?? input.showX ?? input.MapX ?? input.mapX ?? input.x ?? 0),
    ShowY: roundCoord(input.ShowY ?? input.showY ?? input.MapY ?? input.mapY ?? input.y ?? 0),
    BindMode: normalizeBindMode(input.BindMode ?? input.bindMode),
    _meta: input._meta || null,
  };
}

function exportShape(stations) {
  return stations.map((station, index) => ({
    Id: Number(station.Id || index + 1),
    Name: station.Name || "",
    Code: station.Code == null ? "" : String(station.Code),
    MapX: roundCoord(station.MapX),
    MapY: roundCoord(station.MapY),
    ShowX: roundCoord(station.ShowX),
    ShowY: roundCoord(station.ShowY),
    BindMode: normalizeBindMode(station.BindMode),
  }));
}

function downloadJsonFile(data, filename) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadTextFile(text, filename, type = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function stationKey(value) {
  return value == null ? "" : String(value).trim();
}

function roundCustomerCoord(value) {
  return Number(Number(value).toFixed(1));
}

function pixelToCustomerPoint(x, y, size) {
  const width = size.width || 4096;
  const height = size.height || 4096;
  return [
    roundCustomerCoord(155 - (Number(y) / height) * 310),
    roundCustomerCoord((Number(x) / width) * 310 - 155),
  ];
}

function formatOfficialCoord(value) {
  return Number(value).toPrecision(17).replace(/(\.\d*?)0+$/u, "$1").replace(/\.$/u, "");
}

function pixelToOfficialPoint(x, y, size) {
  const width = size.width || 4096;
  const height = size.height || 4096;
  const extent = 4891.96981025;
  const earthRadius = 6378137;
  const mercatorX = (Number(x) / width) * extent * 2 - extent;
  const mercatorY = extent - (Number(y) / height) * extent * 2;
  const lon = (mercatorX / earthRadius) * (180 / Math.PI);
  const lat = (2 * Math.atan(Math.exp(mercatorY / earthRadius)) - Math.PI / 2) * (180 / Math.PI);
  return [lon, lat];
}

function pixelToOfficialLocation(x, y, size) {
  const [lon, lat] = pixelToOfficialPoint(x, y, size);
  return `${formatOfficialCoord(lon)}, ${formatOfficialCoord(lat)}`;
}

function findAssignedArraySource(text, variableName) {
  const assignment = new RegExp(`\\b${variableName}\\s*=`, "m").exec(text);
  if (!assignment) return "";
  const start = text.indexOf("[", assignment.index);
  if (start < 0) return "";

  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (lineComment) {
      if (char === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = "";
      }
      continue;
    }
    if (char === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (char === "\"" || char === "'") {
      quote = char;
      continue;
    }
    if (char === "[") depth += 1;
    if (char === "]") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return "";
}

function stripJsComments(text) {
  let output = "";
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (lineComment) {
      if (char === "\n") {
        lineComment = false;
        output += char;
      }
      continue;
    }
    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = "";
      }
      continue;
    }
    if (char === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (char === "\"" || char === "'") quote = char;
    output += char;
  }

  return output;
}

function parseLooseJson(text) {
  const withoutComments = stripJsComments(text).replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(withoutComments);
}

function parseCustomerStationTemplate(text) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("客服模板为空");

  if (trimmed.startsWith("[")) {
    return { kind: "json-array", items: parseLooseJson(trimmed) };
  }

  if (trimmed.startsWith("{")) {
    const parsed = parseLooseJson(trimmed);
    if (Array.isArray(parsed.stationlist)) return { kind: "json-object", object: parsed, items: parsed.stationlist };
    if (Array.isArray(parsed.stationList)) return { kind: "json-object", object: parsed, items: parsed.stationList, key: "stationList" };
    throw new Error("JSON 对象里没有 stationlist 数组");
  }

  const arraySource = findAssignedArraySource(text, "stationlist");
  if (arraySource) return { kind: "js-var", items: parseLooseJson(arraySource) };

  if (/mapallstationlist\.js/.test(text) || /stationlist\.forEach/.test(text)) {
    throw new Error("这个 HTML 只引用 stationlist，请导入 src/js/common/mapallstationlist.js 文件");
  }

  throw new Error("没有找到 var stationlist = [...] 数据");
}

function buildCustomerStationTemplateOutput(template, items) {
  if (template.kind === "json-array") return { text: JSON.stringify(items, null, 4), extension: "json" };
  if (template.kind === "json-object") {
    const key = template.key || "stationlist";
    return {
      text: JSON.stringify({ ...template.object, [key]: items }, null, 4),
      extension: "json",
    };
  }
  return { text: `var stationlist = ${JSON.stringify(items, null, 4)};\n`, extension: "js" };
}

function parseOfficialStationTemplate(text) {
  const parsed = parseLooseJson(text.trim());
  if (Array.isArray(parsed)) return { kind: "json-array", items: parsed };
  if (Array.isArray(parsed.Data)) return { kind: "api-object", object: parsed, items: parsed.Data };
  if (Array.isArray(parsed.data)) return { kind: "api-object", object: parsed, items: parsed.data, key: "data" };
  throw new Error("公众号模板需要是数组，或包含 Data 数组的接口 JSON");
}

function buildOfficialStationTemplateOutput(template, items) {
  if (template.kind === "json-array") return JSON.stringify(items, null, 4);
  const key = template.key || "Data";
  return JSON.stringify({ ...template.object, [key]: items }, null, 4);
}

function normalizeStationName(value) {
  return stationKey(value)
    .replace(/[（(].*?[）)]/g, "")
    .replace(/[【】\[\]{}<>《》]/g, "")
    .replace(/[·•\s_\-—]/g, "")
    .toLocaleLowerCase();
}

function stationNameVariants(value) {
  const name = normalizeStationName(value);
  if (!name) return [];

  const variants = [name];
  if (name.endsWith("站") && name.length > 2) {
    variants.push(name.slice(0, -1));
  } else if (name.length > 1) {
    variants.push(`${name}站`);
  }

  return [...new Set(variants)];
}

function addLookupValue(map, key, station) {
  if (!key) return;
  const items = map.get(key) || [];
  items.push(station);
  map.set(key, items);
}

function uniqueStations(items) {
  const seen = new Set();
  return items.filter((station) => {
    const key = `${station.Id}:${station.Code}:${station.Name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function stationLabel(station) {
  if (!station) return "";
  return station.Name || station.Code || `Id ${station.Id}`;
}

function templateItemLabel(item, sequenceIndex) {
  const name = stationKey(item.Name ?? item.name);
  const code = stationKey(item.Code ?? item.code ?? item.StationId ?? item.stationId);
  const id = stationKey(item.Id ?? item.id);
  if (name) return `Name=${name}`;
  if (code) return `Code=${code}`;
  if (id) return `Id=${id}`;
  return `第 ${sequenceIndex + 1} 个坐标对象`;
}

function formatPreservedValue(value) {
  if (typeof value === "string") return value;
  const serialized = JSON.stringify(value);
  return serialized === undefined ? String(value) : serialized;
}

function markIssueAsPreserved(issue, item, fields) {
  if (!issue) return issue;
  const originalValues = fields
    .filter(({ tokens }) => hasDataPath(item, tokens))
    .map(({ label, tokens }) => `${label}=${formatPreservedValue(getDataPath(item, tokens))}`);
  const originalText = originalValues.length ? `（${originalValues.join("，")}）` : "";

  return {
    ...issue,
    preserved: true,
    originalValues,
    message: `${issue.message}；未执行替换，原数据已保留${originalText}`,
  };
}

function makeStationLookup(stations) {
  const byCode = new Map();
  const byId = new Map();
  const byName = new Map();
  const nameCandidates = [];
  const byIndex = [];

  stations.forEach((station) => {
    byIndex.push(station);
    const code = stationKey(station.Code);
    const id = stationKey(station.Id);
    const names = stationNameVariants(station.Name);
    const name = names[0] || "";
    addLookupValue(byCode, code, station);
    addLookupValue(byId, id, station);
    names.forEach((candidate) => addLookupValue(byName, candidate, station));
    if (name) nameCandidates.push({ name, station });
  });

  return { byCode, byId, byName, nameCandidates, byIndex };
}

function matchUnique(matches, issueFactory) {
  const unique = uniqueStations(matches || []);
  if (unique.length === 1) return { station: unique[0], issue: null };
  if (unique.length > 1) return { station: null, issue: issueFactory(unique) };
  return { station: null, issue: null };
}

function findStationForTemplate(item, lookup, sequenceIndex, path, options = {}) {
  const { allowPartial = true, allowIdFallback = true, allowIndexFallback = true } = options;
  const code = stationKey(item.Code ?? item.code ?? item.StationId ?? item.stationId);
  const id = stationKey(item.Id ?? item.id);
  const rawName = stationKey(item.Name ?? item.name);
  const nameVariants = stationNameVariants(rawName);
  const name = nameVariants[0] || "";
  const label = templateItemLabel(item, sequenceIndex);

  if (code) {
    const codeMatch = matchUnique(lookup.byCode.get(code), (matches) => ({
      type: "ambiguous",
      severity: "error",
      path,
      label,
      message: `模板 ${label} 的 Code 匹配到多个候选：${matches.map(stationLabel).join("、")}`,
    }));
    if (codeMatch.station || codeMatch.issue) return codeMatch;
  }

  if (name) {
    for (const nameVariant of nameVariants) {
      const exactNameMatch = matchUnique(lookup.byName.get(nameVariant), (matches) => ({
        type: "ambiguous",
        severity: "error",
        path,
        label,
        message: `模板 ${label} 的站名精确匹配到多个候选：${matches.map(stationLabel).join("、")}`,
      }));
      if (exactNameMatch.station || exactNameMatch.issue) return exactNameMatch;
    }

    if (allowPartial) {
      const partialMatches = lookup.nameCandidates
        .filter((candidate) => {
          if (candidate.name.length < 2 || name.length < 2) return false;
          return candidate.name.includes(name) || name.includes(candidate.name);
        })
        .map((candidate) => candidate.station);
      const partialMatch = matchUnique(partialMatches, (matches) => ({
        type: "ambiguous",
        severity: "error",
        path,
        label,
        message: `模板 ${label} 只能部分匹配，但候选不唯一：${matches.map(stationLabel).join("、")}`,
      }));
      if (partialMatch.station) {
        return {
          station: partialMatch.station,
          issue: {
            type: "partial",
            severity: "warning",
            path,
            label,
            message: `模板 ${label} 已按部分站名匹配到 ${stationLabel(partialMatch.station)}，请检查是否正确`,
          },
        };
      }
      if (partialMatch.issue) return partialMatch;
    }
  }

  if (allowIdFallback && id && !rawName && !code) {
    const idMatch = matchUnique(lookup.byId.get(id), (matches) => ({
      type: "ambiguous",
      severity: "error",
      path,
      label,
      message: `模板 ${label} 的 Id 匹配到多个候选：${matches.map(stationLabel).join("、")}`,
    }));
    if (idMatch.station) {
      return {
        station: idMatch.station,
        issue: null,
      };
    }
    if (idMatch.issue) return idMatch;
  }

  if (allowIndexFallback && !code && !rawName && !id && lookup.byIndex[sequenceIndex]) {
    const fallback = lookup.byIndex[sequenceIndex];
    return {
      station: fallback,
      issue: {
        type: "index-fallback",
        severity: "warning",
        path,
        label,
        message: `模板 ${label} 没有站名/Code/Id，已按顺序匹配到 ${stationLabel(fallback)}`,
      },
    };
  }

  return {
    station: null,
    issue: {
      type: "unmatched",
      severity: "error",
      path,
      label,
      message: `模板 ${label} 没有找到可替换的站点，请手动改站名或先绑定 OCR`,
    },
  };
}

function replaceCoordinateFields(template, stations) {
  const lookup = makeStationLookup(stations);
  const coordinateKeys = ["MapX", "MapY", "ShowX", "ShowY"];
  const preservedFields = coordinateKeys.map((key) => ({ label: key, tokens: [key] }));
  let sequenceIndex = 0;
  let replaced = 0;
  const issues = [];

  const visit = (node, path = "$") => {
    if (Array.isArray(node)) return node.map((item, index) => visit(item, `${path}[${index}]`));
    if (!node || typeof node !== "object") return node;

    const hasCoordinateFields = coordinateKeys.some((key) => Object.prototype.hasOwnProperty.call(node, key));
    if (hasCoordinateFields) {
      const { station, issue } = findStationForTemplate(node, lookup, sequenceIndex, path);
      sequenceIndex += 1;
      if (issue) issues.push(station ? issue : markIssueAsPreserved(issue, node, preservedFields));
      if (station) {
        replaced += 1;
        return {
          ...node,
          MapX: roundCoord(station.MapX),
          MapY: roundCoord(station.MapY),
          ShowX: roundCoord(station.ShowX),
          ShowY: roundCoord(station.ShowY),
        };
      }
    }

    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, visit(value, `${path}.${key}`)]));
  };

  return { data: visit(template), replaced, issues };
}

function replaceCustomerStationPoints(items, stations, imageSize) {
  const lookup = makeStationLookup(stations);
  const issues = [];
  let replaced = 0;
  const preservedFields = [
    { label: "fpoint", tokens: ["fpoint"] },
    { label: "ppoint", tokens: ["ppoint"] },
  ];

  const data = items.map((item, index) => {
    const { station, issue } = findStationForTemplate(item, lookup, index, `$[${index}]`, {
      allowPartial: false,
      allowIdFallback: false,
      allowIndexFallback: false,
    });
    if (issue) issues.push(station ? issue : markIssueAsPreserved(issue, item, preservedFields));
    if (!station) return item;

    replaced += 1;
    return {
      ...item,
      fpoint: pixelToCustomerPoint(station.MapX, station.MapY, imageSize),
      ppoint: pixelToCustomerPoint(station.ShowX, station.ShowY, imageSize),
    };
  });

  return { data, replaced, issues };
}

function findStationForOfficialTemplate(item, lookup, path, index) {
  const code = stationKey(item.StationId ?? item.stationId ?? item.Code ?? item.code ?? item.ID ?? item.id);
  const rawName = stationKey(item.Name ?? item.name);
  const nameVariants = stationNameVariants(rawName);
  const name = nameVariants[0] || "";
  const label = templateItemLabel({ ...item, Code: code, Name: rawName }, index);

  if (code) {
    const codeMatch = matchUnique(lookup.byCode.get(code), (matches) => ({
      type: "ambiguous",
      severity: "error",
      path,
      label,
      message: `公众号 ${label} 的 Code 匹配到多个候选：${matches.map(stationLabel).join("、")}`,
    }));
    if (codeMatch.station || codeMatch.issue) return codeMatch;
  }

  if (name) {
    for (const nameVariant of nameVariants) {
      const nameMatch = matchUnique(lookup.byName.get(nameVariant), (matches) => ({
        type: "ambiguous",
        severity: "error",
        path,
        label,
        message: `公众号 ${label} 的站名匹配到多个候选：${matches.map(stationLabel).join("、")}`,
      }));
      if (nameMatch.station || nameMatch.issue) return nameMatch;
    }
  }

  return {
    station: null,
    issue: {
      type: "unmatched",
      severity: "error",
      path,
      label,
      message: `公众号 ${label} 没有找到可替换的站点，请先绑定准确站名或 Code`,
    },
  };
}

function replaceOfficialStationLocations(items, stations, imageSize) {
  const lookup = makeStationLookup(stations);
  const issues = [];
  let replaced = 0;

  const data = items.map((item, index) => {
    const { station, issue } = findStationForOfficialTemplate(item, lookup, `$[${index}]`, index);
    if (issue) {
      issues.push(
        station
          ? issue
          : markIssueAsPreserved(issue, item, [{ label: "Location", tokens: ["Location"] }]),
      );
    }
    if (!station) return item;

    replaced += 1;
    return {
      ...item,
      Location: pixelToOfficialLocation(station.ShowX, station.ShowY, imageSize),
    };
  });

  return { data, replaced, issues };
}

const unifiedFieldOptions = [
  { value: "MapX", label: "MapX" },
  { value: "MapY", label: "MapY" },
  { value: "ShowX", label: "ShowX" },
  { value: "ShowY", label: "ShowY" },
];

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

function createUnifiedRow(field = "MapX", path = "") {
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    field,
    path,
  };
}

function parseDataPath(input) {
  let source = String(input || "").trim();
  if (!source) throw new Error("路径不能为空");
  if (source.startsWith("$.")) source = source.slice(2);
  if (source.startsWith("$")) source = source.slice(1);

  const tokens = [];
  let buffer = "";

  const pushBuffer = () => {
    const key = buffer.trim();
    if (key) tokens.push(key);
    buffer = "";
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === ".") {
      pushBuffer();
      continue;
    }
    if (char === "[") {
      pushBuffer();
      const end = source.indexOf("]", index);
      if (end < 0) throw new Error(`路径 ${input} 缺少 ]`);
      let token = source.slice(index + 1, end).trim();
      if (!token) throw new Error(`路径 ${input} 存在空的 []`);
      if ((token.startsWith("\"") && token.endsWith("\"")) || (token.startsWith("'") && token.endsWith("'"))) {
        token = token.slice(1, -1);
      } else if (/^\d+$/u.test(token)) {
        token = Number(token);
      }
      tokens.push(token);
      index = end;
      continue;
    }
    buffer += char;
  }
  pushBuffer();

  if (!tokens.length) throw new Error("路径不能为空");
  return tokens;
}

function hasDataPath(item, tokens) {
  let current = item;
  for (const token of tokens) {
    if (Array.isArray(current)) {
      if (typeof token !== "number" || token < 0 || token >= current.length) return false;
      current = current[token];
      continue;
    }
    if (!current || typeof current !== "object" || !Object.prototype.hasOwnProperty.call(current, token)) return false;
    current = current[token];
  }
  return true;
}

function getDataPath(item, tokens) {
  let current = item;
  for (const token of tokens) {
    current = current[token];
  }
  return current;
}

function setDataPath(item, tokens, value) {
  let current = item;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    current = current[tokens[index]];
  }
  current[tokens[tokens.length - 1]] = value;
}

function collectCoordinateTargets(root) {
  const coordinateKeys = ["MapX", "MapY", "ShowX", "ShowY"];
  const targets = [];

  const visit = (node, path = "$") => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (!node || typeof node !== "object") return;

    if (coordinateKeys.some((key) => Object.prototype.hasOwnProperty.call(node, key))) {
      targets.push({ item: node, path, index: targets.length });
    }

    Object.entries(node).forEach(([key, value]) => visit(value, `${path}.${key}`));
  };

  visit(root);
  return targets;
}

function looksLikeCustomerItems(items) {
  return (
    Array.isArray(items) &&
    items.some(
      (item) =>
        item &&
        typeof item === "object" &&
        (Array.isArray(item.fpoint) ||
          Array.isArray(item.ppoint) ||
          (Object.prototype.hasOwnProperty.call(item, "StationId") &&
            (Object.prototype.hasOwnProperty.call(item, "LineId") || Object.prototype.hasOwnProperty.call(item, "LineName")))),
    )
  );
}

function looksLikeOfficialItems(items) {
  return (
    Array.isArray(items) &&
    items.some(
      (item) =>
        item &&
        typeof item === "object" &&
        (Object.prototype.hasOwnProperty.call(item, "Location") ||
          Object.prototype.hasOwnProperty.call(item, "LineNo") ||
          Object.prototype.hasOwnProperty.call(item, "HeadLetter")),
    )
  );
}

function detectUnifiedTemplate(text) {
  let customerTemplate = null;
  try {
    customerTemplate = parseCustomerStationTemplate(text);
    if (looksLikeCustomerItems(customerTemplate.items)) {
      return { format: "customer", template: customerTemplate, items: customerTemplate.items };
    }
  } catch {
    customerTemplate = null;
  }

  let officialTemplate = null;
  try {
    officialTemplate = parseOfficialStationTemplate(text);
    if (looksLikeOfficialItems(officialTemplate.items)) {
      return { format: "official", template: officialTemplate, items: officialTemplate.items };
    }
  } catch {
    officialTemplate = null;
  }

  const data = parseLooseJson(text.trim());
  const targets = collectCoordinateTargets(data);
  if (!targets.length) throw new Error("没有找到可替换的坐标对象");
  return { format: "scene", template: { kind: "json", data }, items: targets.map((target) => target.item) };
}

function unifiedFormatLabel(format) {
  if (format === "customer") return "智慧客服 stationlist";
  if (format === "official") return "运营公众号 GetStationList";
  return "通用 JSON 坐标模板";
}

function defaultUnifiedRows(format, all = false) {
  if (format === "customer") {
    const rows = [
      createUnifiedRow("MapY", "fpoint[0]"),
      createUnifiedRow("MapX", "fpoint[1]"),
      createUnifiedRow("ShowY", "ppoint[0]"),
      createUnifiedRow("ShowX", "ppoint[1]"),
    ];
    return all ? rows : rows.slice(0, 1);
  }
  if (format === "official") {
    return [createUnifiedRow("ShowX", "Location")];
  }
  const rows = [
    createUnifiedRow("MapX", "MapX"),
    createUnifiedRow("MapY", "MapY"),
    createUnifiedRow("ShowX", "ShowX"),
    createUnifiedRow("ShowY", "ShowY"),
  ];
  return all ? rows : rows.slice(0, 1);
}

function getUnifiedSample(detected) {
  if (detected.format === "scene") return detected.items[0] || {};
  return detected.items?.[0] || {};
}

function validateUnifiedRules(rows, targets) {
  const errors = [];
  const rules = [];
  const usedPaths = new Set();

  rows.forEach((row, index) => {
    const field = row.field;
    const path = String(row.path || "").trim();
    if (!unifiedFieldOptions.some((option) => option.value === field)) {
      errors.push(`第 ${index + 1} 条规则的左侧字段无效`);
      return;
    }
    if (!path) {
      errors.push(`第 ${index + 1} 条规则缺少右侧路径`);
      return;
    }
    if (usedPaths.has(path)) {
      errors.push(`路径 ${path} 重复，请删除重复替换规则`);
      return;
    }
    usedPaths.add(path);

    try {
      const tokens = parseDataPath(path);
      const missing = targets.find((target) => !hasDataPath(target.item, tokens));
      if (missing) {
        errors.push(`路径 ${path} 在 ${missing.path} 中不存在`);
        return;
      }
      rules.push({ ...row, path, tokens });
    } catch (error) {
      errors.push(error.message || `路径 ${path} 无法解析`);
    }
  });

  if (!rules.length && !errors.length) errors.push("至少需要一条替换规则");
  return { rules, errors };
}

function getUnifiedReplacementValue(station, field, format, size, currentValue, path) {
  if (format === "customer") {
    const mapPoint = pixelToCustomerPoint(station.MapX, station.MapY, size);
    const showPoint = pixelToCustomerPoint(station.ShowX, station.ShowY, size);
    if (field === "MapX") return mapPoint[1];
    if (field === "MapY") return mapPoint[0];
    if (field === "ShowX") return showPoint[1];
    return showPoint[0];
  }

  if (format === "official") {
    const useMapPoint = field.startsWith("Map");
    const x = useMapPoint ? station.MapX : station.ShowX;
    const y = useMapPoint ? station.MapY : station.ShowY;
    const [lon, lat] = pixelToOfficialPoint(x, y, size);
    const lowerPath = String(path || "").toLocaleLowerCase();
    if (typeof currentValue === "string" && (lowerPath.endsWith("location") || currentValue.includes(","))) {
      return `${formatOfficialCoord(lon)}, ${formatOfficialCoord(lat)}`;
    }
    return field.endsWith("X") ? Number(formatOfficialCoord(lon)) : Number(formatOfficialCoord(lat));
  }

  return roundCoord(station[field]);
}

function matchUnifiedStation(item, lookup, index, path, format) {
  if (format === "official") return findStationForOfficialTemplate(item, lookup, path, index);
  if (format === "customer") {
    return findStationForTemplate(item, lookup, index, path, {
      allowPartial: false,
      allowIdFallback: false,
      allowIndexFallback: false,
    });
  }
  return findStationForTemplate(item, lookup, index, path);
}

function buildUnifiedOutput(detected, data) {
  if (detected.format === "customer") return buildCustomerStationTemplateOutput(detected.template, data);
  if (detected.format === "official") {
    return {
      text: buildOfficialStationTemplateOutput(detected.template, data),
      extension: "json",
    };
  }
  return {
    text: JSON.stringify(data, null, 2),
    extension: "json",
  };
}

function replaceUnifiedTemplate(detected, rows, stations, imageSize) {
  const size = imageSize.width && imageSize.height ? imageSize : { width: 4096, height: 4096 };
  const lookup = makeStationLookup(stations);
  const issues = [];
  let replaced = 0;

  if (detected.format === "scene") {
    const data = cloneData(detected.template.data);
    const targets = collectCoordinateTargets(data);
    const { rules, errors } = validateUnifiedRules(rows, targets);
    if (errors.length) return { validationErrors: errors };

    targets.forEach((target) => {
      const { station, issue } = matchUnifiedStation(target.item, lookup, target.index, target.path, detected.format);
      if (issue) {
        issues.push(
          station
            ? issue
            : markIssueAsPreserved(
                issue,
                target.item,
                rules.map((rule) => ({ label: rule.path, tokens: rule.tokens })),
              ),
        );
      }
      if (!station) return;
      replaced += 1;
      rules.forEach((rule) => {
        const currentValue = getDataPath(target.item, rule.tokens);
        setDataPath(target.item, rule.tokens, getUnifiedReplacementValue(station, rule.field, detected.format, size, currentValue, rule.path));
      });
    });

    return { output: buildUnifiedOutput(detected, data), replaced, issues };
  }

  const items = cloneData(detected.items || []);
  const targets = items.map((item, index) => ({ item, path: `$[${index}]`, index }));
  const { rules, errors } = validateUnifiedRules(rows, targets);
  if (errors.length) return { validationErrors: errors };

  targets.forEach((target) => {
    const { station, issue } = matchUnifiedStation(target.item, lookup, target.index, target.path, detected.format);
    if (issue) {
      issues.push(
        station
          ? issue
          : markIssueAsPreserved(
              issue,
              target.item,
              rules.map((rule) => ({ label: rule.path, tokens: rule.tokens })),
            ),
      );
    }
    if (!station) return;
    replaced += 1;
    rules.forEach((rule) => {
      const currentValue = getDataPath(target.item, rule.tokens);
      setDataPath(target.item, rule.tokens, getUnifiedReplacementValue(station, rule.field, detected.format, size, currentValue, rule.path));
    });
  });

  return { output: buildUnifiedOutput(detected, items), replaced, issues };
}

function isPointInPolygon(point, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let current = 0, previous = poly.length - 1; current < poly.length; previous = current, current += 1) {
    const xi = Number(poly[current][0]);
    const yi = Number(poly[current][1]);
    const xj = Number(poly[previous][0]);
    const yj = Number(poly[previous][1]);
    const intersects = yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function isPointInBox(point, box, padding = 8) {
  if (!Array.isArray(box) || box.length < 4) return false;
  const [x0, y0, x1, y1] = box.map(Number);
  return point.x >= x0 - padding && point.x <= x1 + padding && point.y >= y0 - padding && point.y <= y1 + padding;
}

function findOcrTextAtPoint(point, texts) {
  const hits = texts.filter((text) => isPointInPolygon(point, text.poly) || isPointInBox(point, text.box));
  if (!hits.length) return null;
  return hits.sort((left, right) => {
    if (left.stationLike !== right.stationLike) return left.stationLike ? -1 : 1;
    return (right.score || 0) - (left.score || 0);
  })[0];
}

function ControlButton({ children, active, muted, ...props }) {
  return (
    <button className={`control-button${active ? " active" : ""}${muted ? " muted" : ""}`} {...props}>
      {children}
    </button>
  );
}

function Field({ label, value, onChange, type = "text" }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} type={type} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export default function App() {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const imageRef = useRef(null);
  const imageInputRef = useRef(null);
  const jsonInputRef = useRef(null);
  const templateInputRef = useRef(null);
  const customerTemplateInputRef = useRef(null);
  const officialTemplateInputRef = useRef(null);
  const unifiedTemplateInputRef = useRef(null);
  const dragRef = useRef(null);

  const [imageFile, setImageFile] = useState(null);
  const [imageUrl, setImageUrl] = useState("");
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [stations, setStations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState("select");
  const [view, setView] = useState({ scale: 0.25, offsetX: 24, offsetY: 24 });
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 600 });
  const [status, setStatus] = useState("等待上传图片");
  const [isDetecting, setIsDetecting] = useState(false);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [ocrTexts, setOcrTexts] = useState([]);
  const [selectedTextId, setSelectedTextId] = useState(null);
  const [cursorPoint, setCursorPoint] = useState(null);
  const [matchIssues, setMatchIssues] = useState([]);
  const [unifiedImport, setUnifiedImport] = useState(null);
  const [unifiedPreview, setUnifiedPreview] = useState(null);

  const selected = useMemo(
    () => stations.find((station) => station.Id === selectedId) || null,
    [selectedId, stations],
  );

  const selectedBindMode = normalizeBindMode(selected?.BindMode);

  const selectedText = useMemo(
    () => ocrTexts.find((text) => text.id === selectedTextId) || null,
    [ocrTexts, selectedTextId],
  );

  const resetView = useCallback(
    (size = imageSize) => {
      if (!size.width || !size.height || !canvasSize.width || !canvasSize.height) return;
      const scale = Math.min((canvasSize.width - 48) / size.width, (canvasSize.height - 48) / size.height);
      setView({
        scale: Math.max(0.05, scale),
        offsetX: Math.max(24, (canvasSize.width - size.width * scale) / 2),
        offsetY: Math.max(24, (canvasSize.height - size.height * scale) / 2),
      });
    },
    [canvasSize.height, canvasSize.width, imageSize],
  );

  const updateStation = useCallback((id, patch) => {
    setStations((current) =>
      current.map((station) => (station.Id === id ? { ...station, ...patch } : station)),
    );
  }, []);

  const bindTextToStation = useCallback(
    (stationId, textItem) => {
      if (!stationId || !textItem?.center) return;
      setSelectedTextId(textItem.id);
      const currentStation = stations.find((station) => station.Id === stationId);
      const snapToCenter = normalizeBindMode(currentStation?.BindMode) === "center";
      updateStation(stationId, {
        Name: textItem.text || "",
        ...(snapToCenter
          ? {
              MapX: roundCoord(textItem.center[0]),
              MapY: roundCoord(textItem.center[1]),
            }
          : {}),
        _meta: {
          ...(currentStation?._meta || {}),
          ocr: { text: textItem.text, score: textItem.score, textId: textItem.id, snapToCenter },
        },
      });
      setStatus(
        snapToCenter
          ? `已绑定 OCR 并居中：${textItem.text} -> 站点 ${stationId}`
          : `已绑定 OCR 文字，自由点位保留 Map：${textItem.text} -> 站点 ${stationId}`,
      );
    },
    [stations, updateStation],
  );

  const addStationAt = useCallback(
    (x, y) => {
      const nextId = stations.length ? Math.max(...stations.map((station) => Number(station.Id) || 0)) + 1 : 1;
      const station = {
        ...emptyStation,
        Id: nextId,
        MapX: roundCoord(x + 54),
        MapY: roundCoord(y - 32),
        ShowX: roundCoord(x),
        ShowY: roundCoord(y),
      };
      setStations((current) => [...current, station]);
      setSelectedId(nextId);
      setMode("select");
      setStatus(`已新增站点 ${nextId}，已切换到选择模式`);
    },
    [stations],
  );

  const removeSelected = useCallback(() => {
    if (!selected) return;
    setStations((current) => current.filter((station) => station.Id !== selected.Id));
    setSelectedId(null);
    setStatus(`已删除站点 ${selected.Id}`);
  }, [selected]);

  const screenToImage = useCallback(
    (clientX, clientY) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - view.offsetX) / view.scale,
        y: (clientY - rect.top - view.offsetY) / view.scale,
      };
    },
    [view.offsetX, view.offsetY, view.scale],
  );

  const hitTest = useCallback(
    (point) => {
      let best = null;
      const threshold = 16 / view.scale;
      for (const station of stations) {
        const showDistance = Math.hypot(point.x - station.ShowX, point.y - station.ShowY);
        if (showDistance <= threshold && (!best || showDistance < best.distance)) {
          best = { station, target: "point", distance: showDistance };
        }
        const mapDistance = Math.hypot(point.x - station.MapX, point.y - station.MapY);
        if (mapDistance <= threshold && (!best || mapDistance < best.distance)) {
          best = { station, target: "label", distance: mapDistance };
        }
      }
      return best;
    },
    [stations, view.scale],
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    canvas.style.width = `${canvasSize.width}px`;
    canvas.style.height = `${canvasSize.height}px`;

    const context = canvas.getContext("2d");
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, canvasSize.width, canvasSize.height);
    context.fillStyle = "#f7f8fa";
    context.fillRect(0, 0, canvasSize.width, canvasSize.height);

    context.save();
    context.translate(view.offsetX, view.offsetY);
    context.scale(view.scale, view.scale);

    if (image && image.complete && imageSize.width) {
      context.drawImage(image, 0, 0);
      context.strokeStyle = "#d8dde6";
      context.lineWidth = 1 / view.scale;
      context.strokeRect(0, 0, imageSize.width, imageSize.height);
    }

    const markerRadius = 8 / view.scale;
    const selectedRadius = 12 / view.scale;
    const lineWidth = 2 / view.scale;
    const cross = 7 / view.scale;

    for (const textItem of ocrTexts) {
      const isSelectedText = textItem.id === selectedTextId;
      const poly = textItem.poly || [];
      if (poly.length >= 3) {
        context.strokeStyle = isSelectedText
          ? "#0f62fe"
          : textItem.stationLike
            ? "rgba(194, 116, 0, 0.74)"
            : "rgba(102, 112, 133, 0.45)";
        context.fillStyle = isSelectedText ? "rgba(15, 98, 254, 0.1)" : "rgba(255, 255, 255, 0.06)";
        context.lineWidth = (isSelectedText ? 2 : 1.2) / view.scale;
        context.beginPath();
        context.moveTo(poly[0][0], poly[0][1]);
        for (let index = 1; index < poly.length; index += 1) {
          context.lineTo(poly[index][0], poly[index][1]);
        }
        context.closePath();
        context.fill();
        context.stroke();
      }

      if (textItem.center) {
        const [x, y] = textItem.center;
        context.strokeStyle = isSelectedText ? "#0f62fe" : "#c27400";
        context.lineWidth = 1.4 / view.scale;
        context.beginPath();
        context.moveTo(x - cross * 0.7, y);
        context.lineTo(x + cross * 0.7, y);
        context.moveTo(x, y - cross * 0.7);
        context.lineTo(x, y + cross * 0.7);
        context.stroke();
      }

      if (textItem.text) {
        const [boxX = textItem.center?.[0] || 0, boxY = textItem.center?.[1] || 0] = textItem.box || [];
        const fontSize = 12 / view.scale;
        const padX = 4 / view.scale;
        const padY = 3 / view.scale;
        const labelX = Number(boxX);
        const labelY = Math.max(0, Number(boxY) - fontSize - 7 / view.scale);
        const maxWidth = 180 / view.scale;
        context.font = `${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
        context.textBaseline = "top";
        const labelWidth = Math.min(context.measureText(textItem.text).width, maxWidth);
        context.fillStyle = isSelectedText
          ? "rgba(15, 98, 254, 0.92)"
          : textItem.stationLike
            ? "rgba(255, 250, 240, 0.94)"
            : "rgba(248, 250, 252, 0.84)";
        context.strokeStyle = isSelectedText ? "rgba(7, 63, 159, 0.55)" : "rgba(102, 112, 133, 0.25)";
        context.lineWidth = 1 / view.scale;
        context.beginPath();
        context.roundRect(labelX - padX, labelY - padY, labelWidth + padX * 2, fontSize + padY * 2, 4 / view.scale);
        context.fill();
        context.stroke();
        context.save();
        context.beginPath();
        context.rect(labelX, labelY, labelWidth, fontSize + padY);
        context.clip();
        context.fillStyle = isSelectedText ? "#ffffff" : textItem.stationLike ? "#8a5200" : "#667085";
        context.fillText(textItem.text, labelX, labelY);
        context.restore();
      }
    }

    for (const station of stations) {
      const isSelected = station.Id === selectedId;
      context.strokeStyle = isSelected ? "#0f62fe" : "rgba(32, 44, 67, 0.35)";
      context.setLineDash([4 / view.scale, 5 / view.scale]);
      context.lineWidth = 1.2 / view.scale;
      context.beginPath();
      context.moveTo(station.ShowX, station.ShowY);
      context.lineTo(station.MapX, station.MapY);
      context.stroke();
      context.setLineDash([]);

      context.fillStyle = isSelected ? "#0f62fe" : "#ffffff";
      context.strokeStyle = isSelected ? "#0b4ed1" : "#18835e";
      context.lineWidth = lineWidth;
      context.beginPath();
      context.arc(station.ShowX, station.ShowY, isSelected ? selectedRadius : markerRadius, 0, Math.PI * 2);
      context.fill();
      context.stroke();

      context.strokeStyle = isSelected ? "#f59f00" : "#c27400";
      context.lineWidth = lineWidth;
      context.beginPath();
      context.moveTo(station.MapX - cross, station.MapY);
      context.lineTo(station.MapX + cross, station.MapY);
      context.moveTo(station.MapX, station.MapY - cross);
      context.lineTo(station.MapX, station.MapY + cross);
      context.stroke();

      if (isSelected) {
        context.fillStyle = "rgba(15, 98, 254, 0.12)";
        context.strokeStyle = "rgba(15, 98, 254, 0.5)";
        context.lineWidth = 1 / view.scale;
        context.beginPath();
        context.arc(station.ShowX, station.ShowY, selectedRadius * 1.65, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      }
    }

    context.restore();
  }, [
    canvasSize.height,
    canvasSize.width,
    imageSize.height,
    imageSize.width,
    ocrTexts,
    selectedId,
    selectedTextId,
    stations,
    view,
  ]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (unifiedImport || unifiedPreview) return;
      if (event.key !== "Backspace" && event.key !== "Delete") return;
      const target = event.target;
      const tagName = target?.tagName;
      const isEditing =
        target?.isContentEditable ||
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT";
      if (isEditing) return;
      if (!selected) return;
      event.preventDefault();
      removeSelected();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [removeSelected, selected, unifiedImport, unifiedPreview]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) {
        setCanvasSize({ width: Math.max(360, box.width), height: Math.max(320, box.height) });
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (imageSize.width && imageSize.height) resetView(imageSize);
  }, [imageSize.width, imageSize.height]);

  const loadImage = useCallback((file) => {
    if (!file) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setImageSize({ width: image.naturalWidth, height: image.naturalHeight });
      setStatus(`已载入 ${file.name} (${image.naturalWidth} x ${image.naturalHeight})`);
    };
    image.src = url;
    setImageFile(file);
    setImageUrl(url);
    setStations([]);
    setOcrTexts([]);
    setSelectedId(null);
    setSelectedTextId(null);
    setCursorPoint(null);
    setMatchIssues([]);
  }, [imageUrl]);

  const runDetect = useCallback(async () => {
    if (!imageFile) {
      setStatus("请先上传图片");
      return;
    }
    setIsDetecting(true);
    setStatus("正在本地识别点位...");
    try {
      const form = new FormData();
      form.append("image", imageFile);
      form.append("settings", JSON.stringify({}));
      const response = await fetch("/api/detect", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "识别失败");
      const nextStations = (data.stations || []).map(toStation);
      setStations(nextStations);
      setSelectedId(nextStations[0]?.Id || null);
      setMatchIssues([]);
      setStatus(`识别完成：${data.count} 个候选点位`);
    } catch (error) {
      setStatus(error.message || "识别失败");
    } finally {
      setIsDetecting(false);
    }
  }, [imageFile]);

  const removeOcrText = useCallback(
    (textId) => {
      const removed = ocrTexts.find((item) => item.id === textId);
      setOcrTexts((current) => current.filter((item) => item.id !== textId));
      if (selectedTextId === textId) setSelectedTextId(null);
      setStatus(`已删除 OCR 文字：${removed?.text || textId}`);
    },
    [ocrTexts, selectedTextId],
  );

  const runOcr = useCallback(async () => {
    if (!imageFile) {
      setStatus("请先上传图片");
      return;
    }
    setIsOcrRunning(true);
    setStatus("正在本地 OCR 识别站名，首次运行可能较慢...");
    try {
      const form = new FormData();
      form.append("image", imageFile);
      form.append("settings", JSON.stringify({ minScore: 0.45 }));
      const response = await fetch("/api/ocr", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "OCR 失败");
      setOcrTexts(data.texts || []);
      setSelectedTextId(data.texts?.[0]?.id || null);
      setStatus(`OCR 完成：${data.count} 个文字框，${(data.texts || []).filter((item) => item.stationLike).length} 个候选站名`);
    } catch (error) {
      setStatus(error.message || "OCR 失败");
    } finally {
      setIsOcrRunning(false);
    }
  }, [imageFile]);

  const applyOcrToStations = useCallback(() => {
    const candidates = ocrTexts.filter((item) => item.stationLike && item.center && item.score >= 0.55);
    if (!stations.length || !candidates.length) {
      setStatus("没有可匹配的站点或 OCR 文本");
      return;
    }

    const pairs = [];
    for (const station of stations) {
      for (const text of candidates) {
        const distance = Math.hypot(station.ShowX - text.center[0], station.ShowY - text.center[1]);
        if (distance <= 190) {
          pairs.push({ stationId: station.Id, text, distance });
        }
      }
    }
    pairs.sort((left, right) => left.distance - right.distance);

    const usedStations = new Set();
    const usedTexts = new Set();
    const assignments = new Map();
    for (const pair of pairs) {
      if (usedStations.has(pair.stationId) || usedTexts.has(pair.text.id)) continue;
      usedStations.add(pair.stationId);
      usedTexts.add(pair.text.id);
      assignments.set(pair.stationId, pair.text);
    }

    const centeredCount = stations.filter(
      (station) => assignments.has(station.Id) && normalizeBindMode(station.BindMode) === "center",
    ).length;
    const freeCount = assignments.size - centeredCount;
    setStations((current) =>
      current.map((station) => {
        const text = assignments.get(station.Id);
        if (!text) return station;
        const snapToCenter = normalizeBindMode(station.BindMode) === "center";
        return {
          ...station,
          Name: station.Name || text.text,
          ...(snapToCenter
            ? {
                MapX: roundCoord(text.center[0]),
                MapY: roundCoord(text.center[1]),
              }
            : {}),
          _meta: {
            ...(station._meta || {}),
            ocr: { text: text.text, score: text.score, textId: text.id, snapToCenter },
          },
        };
      }),
    );
    setStatus(
      `已匹配 OCR：${assignments.size} 个站点；居中 ${centeredCount} 个，自由 ${freeCount} 个`,
    );
  }, [ocrTexts, stations]);

  const importJson = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error("JSON 根节点需要是数组");
        const next = parsed.map(toStation);
        setStations(next);
        setSelectedId(next[0]?.Id || null);
        setMatchIssues([]);
        setStatus(`已导入 JSON：${next.length} 个站点`);
      } catch (error) {
        setStatus(error.message || "JSON 导入失败");
      }
    };
    reader.readAsText(file, "utf-8");
  }, []);

  const importTemplateJson = useCallback(
    (file) => {
      if (!file) return;
      if (!stations.length) {
        setStatus("请先识别或导入站点，再导入模板");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const { data, replaced, issues } = replaceCoordinateFields(parsed, stations);
          const outputName = file.name.replace(/\.json$/i, "") || "template";
          downloadJsonFile(data, `${outputName}_with_coordinates.json`);
          setMatchIssues(issues);
          const preservedCount = issues.filter((issue) => issue.preserved).length;
          setStatus(
            preservedCount
              ? `模板已替换坐标：${replaced} 个站点；${preservedCount} 个点未替换，原数据已保留，请检查右侧列表`
              : issues.length
                ? `模板已替换坐标：${replaced} 个站点；发现 ${issues.length} 个匹配提示，请检查右侧列表`
              : `模板已替换坐标：${replaced} 个站点；其它字段已保留`,
          );
        } catch (error) {
          setStatus(error.message || "模板导入失败");
        }
      };
      reader.readAsText(file, "utf-8");
    },
    [stations],
  );

  const importCustomerTemplate = useCallback(
    (file) => {
      if (!file) return;
      if (!stations.length) {
        setStatus("请先识别或导入站点，再导入客服模板");
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const template = parseCustomerStationTemplate(String(reader.result));
          if (!Array.isArray(template.items)) throw new Error("客服模板 stationlist 需要是数组");
          const size = imageSize.width && imageSize.height ? imageSize : { width: 4096, height: 4096 };
          const { data, replaced, issues } = replaceCustomerStationPoints(template.items, stations, size);
          const output = buildCustomerStationTemplateOutput(template, data);
          const outputName = file.name.replace(/\.(js|json|html)$/i, "") || "mapallstationlist";
          downloadTextFile(
            output.text,
            `${outputName}_customer_coordinates.${output.extension}`,
            output.extension === "js" ? "application/javascript;charset=utf-8" : "application/json;charset=utf-8",
          );
          setMatchIssues(issues);
          const preservedCount = issues.filter((issue) => issue.preserved).length;
          setStatus(
            preservedCount
              ? `客服模板已替换：${replaced} 个站点；${preservedCount} 个点未替换，原数据已保留，请检查右侧列表`
              : issues.length
                ? `客服模板已替换：${replaced} 个站点；发现 ${issues.length} 个匹配提示，请检查右侧列表`
              : `客服模板已替换：${replaced} 个站点；已生成 fpoint/ppoint 坐标`,
          );
        } catch (error) {
          setStatus(error.message || "客服模板导入失败");
        }
      };
      reader.readAsText(file, "utf-8");
    },
    [imageSize, stations],
  );

  const importOfficialTemplate = useCallback(
    (file) => {
      if (!file) return;
      if (!stations.length) {
        setStatus("请先识别或导入站点，再导入公众号模板");
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const template = parseOfficialStationTemplate(String(reader.result));
          if (!Array.isArray(template.items)) throw new Error("公众号模板站点列表需要是数组");
          const size = imageSize.width && imageSize.height ? imageSize : { width: 4096, height: 4096 };
          const { data, replaced, issues } = replaceOfficialStationLocations(template.items, stations, size);
          const output = buildOfficialStationTemplateOutput(template, data);
          const outputName = file.name.replace(/\.(json|txt)$/i, "") || "official_station_list";
          downloadTextFile(output, `${outputName}_official_locations.json`, "application/json;charset=utf-8");
          setMatchIssues(issues);
          const preservedCount = issues.filter((issue) => issue.preserved).length;
          setStatus(
            preservedCount
              ? `公众号模板已替换：${replaced} 个站点；${preservedCount} 个点未替换，原数据已保留，请检查右侧列表`
              : issues.length
                ? `公众号模板已替换：${replaced} 个站点；发现 ${issues.length} 个匹配提示，请检查右侧列表`
              : `公众号模板已替换：${replaced} 个站点；已生成 Location 坐标`,
          );
        } catch (error) {
          setStatus(error.message || "公众号模板导入失败");
        }
      };
      reader.readAsText(file, "utf-8");
    },
    [imageSize, stations],
  );

  const importUnifiedTemplate = useCallback(
    (file) => {
      if (!file) return;
      if (!stations.length) {
        setStatus("请先识别或导入站点，再使用统一导入模板");
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const detected = detectUnifiedTemplate(String(reader.result));
          setUnifiedPreview(null);
          setUnifiedImport({
            fileName: file.name,
            baseName: file.name.replace(/\.(js|json|html|txt)$/i, "") || "template",
            detected,
            rows: defaultUnifiedRows(detected.format),
            errors: [],
            sample: getUnifiedSample(detected),
          });
          setStatus(`已解析统一模板：${unifiedFormatLabel(detected.format)}`);
        } catch (error) {
          setStatus(error.message || "统一模板导入失败");
        }
      };
      reader.readAsText(file, "utf-8");
    },
    [stations.length],
  );

  const updateUnifiedRow = useCallback((rowId, patch) => {
    setUnifiedImport((current) => {
      if (!current) return current;
      return {
        ...current,
        errors: [],
        rows: current.rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)),
      };
    });
  }, []);

  const addUnifiedRow = useCallback(() => {
    setUnifiedImport((current) => {
      if (!current) return current;
      return {
        ...current,
        errors: [],
        rows: [...current.rows, createUnifiedRow("MapX", "")],
      };
    });
  }, []);

  const removeUnifiedRow = useCallback((rowId) => {
    setUnifiedImport((current) => {
      if (!current) return current;
      return {
        ...current,
        errors: [],
        rows: current.rows.length <= 1 ? current.rows : current.rows.filter((row) => row.id !== rowId),
      };
    });
  }, []);

  const fillUnifiedDefaultRows = useCallback(() => {
    setUnifiedImport((current) => {
      if (!current) return current;
      return {
        ...current,
        errors: [],
        rows: defaultUnifiedRows(current.detected.format, true),
      };
    });
  }, []);

  const runUnifiedReplacement = useCallback(() => {
    if (!unifiedImport) return;

    const result = replaceUnifiedTemplate(unifiedImport.detected, unifiedImport.rows, stations, imageSize);
    if (result.validationErrors?.length) {
      setUnifiedImport((current) => (current ? { ...current, errors: result.validationErrors } : current));
      setStatus(`统一导入校验失败：${result.validationErrors[0]}`);
      return;
    }

    const extension = result.output.extension || "json";
    const suffix =
      unifiedImport.detected.format === "customer"
        ? "customer_coordinates"
        : unifiedImport.detected.format === "official"
          ? "official_locations"
          : "with_coordinates";
    const mime = extension === "js" ? "application/javascript;charset=utf-8" : "application/json;charset=utf-8";
    const text = result.output.text;
    setUnifiedPreview({
      fileName: `${unifiedImport.baseName}_${suffix}.${extension}`,
      text,
      previewText: text.length > 30000 ? `${text.slice(0, 30000)}\n... 预览已截断，下载文件包含完整内容` : text,
      mime,
      replaced: result.replaced,
      issues: result.issues,
      format: unifiedImport.detected.format,
    });
    setUnifiedImport(null);
    setMatchIssues(result.issues);
    const preservedCount = result.issues.filter((issue) => issue.preserved).length;
    setStatus(
      preservedCount
        ? `统一模板已替换：${result.replaced} 个站点；${preservedCount} 个点未替换，原数据已保留`
        : result.issues.length
          ? `统一模板已替换：${result.replaced} 个站点；发现 ${result.issues.length} 个匹配提示`
        : `统一模板已替换：${result.replaced} 个站点，请预览后下载`,
    );
  }, [imageSize, stations, unifiedImport]);

  const downloadUnifiedPreview = useCallback(() => {
    if (!unifiedPreview) return;
    downloadTextFile(unifiedPreview.text, unifiedPreview.fileName, unifiedPreview.mime);
    setStatus(`已下载 ${unifiedPreview.fileName}`);
  }, [unifiedPreview]);

  const exportJson = useCallback(() => {
    downloadJsonFile(exportShape(stations), "scene_list_generated.json");
    setStatus(`已导出 JSON：${stations.length} 个站点`);
  }, [stations]);

  const copyJson = useCallback(async () => {
    await navigator.clipboard.writeText(JSON.stringify(exportShape(stations), null, 2));
    setStatus("JSON 已复制");
  }, [stations]);

  const onCanvasMouseDown = useCallback(
    (event) => {
      if (event.button !== 0) return;
      if (!imageSize.width) return;
      const point = screenToImage(event.clientX, event.clientY);
      if (mode === "add") {
        addStationAt(point.x, point.y);
        return;
      }
      const hit = hitTest(point);
      if (hit) {
        setSelectedId(hit.station.Id);
        dragRef.current = {
          type: "point",
          target: hit.target,
          id: hit.station.Id,
        };
      } else {
        dragRef.current = {
          type: "pan",
          startX: event.clientX,
          startY: event.clientY,
          offsetX: view.offsetX,
          offsetY: view.offsetY,
        };
      }
    },
    [addStationAt, hitTest, imageSize.width, mode, screenToImage, view.offsetX, view.offsetY],
  );

  const onCanvasMouseMove = useCallback(
    (event) => {
      if (imageSize.width) {
        const hoveredPoint = screenToImage(event.clientX, event.clientY);
        setCursorPoint({ x: hoveredPoint.x, y: hoveredPoint.y });
      }
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.type === "pan") {
        setView((current) => ({
          ...current,
          offsetX: drag.offsetX + event.clientX - drag.startX,
          offsetY: drag.offsetY + event.clientY - drag.startY,
        }));
        return;
      }
      const point = screenToImage(event.clientX, event.clientY);
      if (drag.target === "label") {
        const hoveredText = findOcrTextAtPoint(point, ocrTexts);
        if (hoveredText) setSelectedTextId(hoveredText.id);
      }
      const patch =
        drag.target === "label"
          ? { MapX: roundCoord(point.x), MapY: roundCoord(point.y) }
          : { ShowX: roundCoord(point.x), ShowY: roundCoord(point.y) };
      updateStation(drag.id, patch);
    },
    [imageSize.width, ocrTexts, screenToImage, updateStation],
  );

  const onCanvasMouseUp = useCallback((event) => {
    const drag = dragRef.current;
    if (drag?.type === "point" && drag.target === "label" && event?.clientX != null) {
      const point = screenToImage(event.clientX, event.clientY);
      const textItem = findOcrTextAtPoint(point, ocrTexts);
      if (textItem) bindTextToStation(drag.id, textItem);
    }
    dragRef.current = null;
  }, [bindTextToStation, ocrTexts, screenToImage]);

  const onCanvasMouseLeave = useCallback(
    (event) => {
      setCursorPoint(null);
      onCanvasMouseUp(event);
    },
    [onCanvasMouseUp],
  );

  const onCanvasContextMenu = useCallback((event) => {
    event.preventDefault();
  }, []);

  const onWheel = useCallback(
    (event) => {
      if (!imageSize.width) return;
      event.preventDefault();
      const canvas = canvasRef.current;
      const rect = canvas.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const imageX = (cursorX - view.offsetX) / view.scale;
      const imageY = (cursorY - view.offsetY) / view.scale;
      const factor = event.deltaY > 0 ? 0.9 : 1.1;
      const nextScale = Math.min(4, Math.max(0.04, view.scale * factor));
      setView({
        scale: nextScale,
        offsetX: cursorX - imageX * nextScale,
        offsetY: cursorY - imageY * nextScale,
      });
    },
    [imageSize.width, view.offsetX, view.offsetY, view.scale],
  );

  const selectedMeta = selected?._meta;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <CircleDot size={21} />
          <div>
            <strong>本地图像识别工具</strong>
            <span>{imageSize.width ? `${imageSize.width} x ${imageSize.height}` : "未载入图片"}</span>
          </div>
        </div>
        <div className="toolbar">
          <input
            ref={imageInputRef}
            className="hidden-input"
            type="file"
            accept="image/*"
            onChange={(event) => {
              loadImage(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <input
            ref={jsonInputRef}
            className="hidden-input"
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              importJson(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <input
            ref={templateInputRef}
            className="hidden-input"
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              importTemplateJson(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <input
            ref={customerTemplateInputRef}
            className="hidden-input"
            type="file"
            accept=".js,.json,.html,text/javascript,application/javascript,application/json,text/html"
            onChange={(event) => {
              importCustomerTemplate(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <input
            ref={officialTemplateInputRef}
            className="hidden-input"
            type="file"
            accept="application/json,.json,.txt"
            onChange={(event) => {
              importOfficialTemplate(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <input
            ref={unifiedTemplateInputRef}
            className="hidden-input"
            type="file"
            accept=".js,.json,.html,.txt,text/javascript,application/javascript,application/json,text/html,text/plain"
            onChange={(event) => {
              importUnifiedTemplate(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <ControlButton title="上传图片" onClick={() => imageInputRef.current?.click()}>
            <Upload size={17} />
            上传图片
          </ControlButton>
          <ControlButton title="导入 JSON 模板" onClick={() => jsonInputRef.current?.click()}>
            <FileJson size={17} />
            导入点位 JSON
          </ControlButton>

          <ControlButton title="自动识别点位" onClick={runDetect} disabled={!imageFile || isDetecting}>
            {isDetecting ? <Loader2 className="spin" size={17} /> : <ScanSearch size={17} />}
            自动识别点位
          </ControlButton>
          <ControlButton title="识别站名" onClick={runOcr} disabled={!imageFile || isOcrRunning}>
            {isOcrRunning ? <Loader2 className="spin" size={17} /> : <ScanText size={17} />}
            识别站名
          </ControlButton>
          <ControlButton title="匹配 OCR 到站点" onClick={applyOcrToStations} disabled={!stations.length || !ocrTexts.length}>
            <Wand2 size={17} />
            匹配 OCR
          </ControlButton>
          <ControlButton title="导出 JSON" onClick={exportJson} disabled={!stations.length}>
            <Download size={17} />
            导出点位 JSON
          </ControlButton>
          <ControlButton title="统一导入任意模板，手动选择替换字段" onClick={() => unifiedTemplateInputRef.current?.click()} disabled={!stations.length}>
            <FileJson size={17} />
            统一导入模板
          </ControlButton>
          <ControlButton title="导入模板并只替换坐标字段" onClick={() => templateInputRef.current?.click()} disabled={!stations.length}>
            <FileJson size={17} />
            导入模板（APP）
          </ControlButton>
          <ControlButton title="导入客服 stationlist 模板并生成 fpoint/ppoint" onClick={() => customerTemplateInputRef.current?.click()} disabled={!stations.length}>
            <FileJson size={17} />
            导入客服机模板
          </ControlButton>
          <ControlButton title="导入运营公众号 GetStationList JSON 并生成 Location" onClick={() => officialTemplateInputRef.current?.click()} disabled={!stations.length}>
            <FileJson size={17} />
            导入公众号模板
          </ControlButton>

          <ControlButton title="复制 JSON" onClick={copyJson} disabled={!stations.length} muted>
            <Copy size={17} />
          </ControlButton>
        </div>
      </header>

      <main className="workspace">
        <section className="canvas-column">
          <div className="canvas-tools">
            <div className="canvas-control-groups">
              <div className="segmented">
                <button className={mode === "select" ? "selected" : ""} onClick={() => setMode("select")}>
                  <MousePointer2 size={16} />
                  选择
                </button>
                <button className={mode === "add" ? "selected" : ""} onClick={() => setMode("add")}>
                  <Plus size={16} />
                  新增点
                </button>
              </div>
            </div>
            <div className="canvas-stats">
              <span>{stations.length} 个站点</span>
              <span className="cursor-readout">
                鼠标 {cursorPoint ? `${roundCoord(cursorPoint.x)}, ${roundCoord(cursorPoint.y)}` : "-, -"}
              </span>
              <span>{Math.round(view.scale * 100)}%</span>
              <button onClick={() => resetView()} title="重置视图">
                <RotateCcw size={15} />
              </button>
            </div>
          </div>
          <div className="stage" ref={stageRef}>
            {!imageSize.width && (
              <div className="empty-state">
                <ImagePlus size={36} />
                <strong>上传线路图</strong>
              </div>
            )}
            <canvas
              ref={canvasRef}
              onMouseDown={onCanvasMouseDown}
              onMouseMove={onCanvasMouseMove}
              onMouseUp={onCanvasMouseUp}
              onMouseLeave={onCanvasMouseLeave}
              onContextMenu={onCanvasContextMenu}
              onWheel={onWheel}
            />
          </div>
        </section>

        <aside className="side-panel">
          <section className="inspector">
            <div className="panel-title">
              <span>坐标编辑</span>
              <button onClick={removeSelected} disabled={!selected} title="删除站点">
                <Trash2 size={16} />
              </button>
            </div>
            {selected ? (
              <>
                <div className="field-grid">
                  <Field label="Id" type="number" value={selected.Id} onChange={(value) => updateStation(selected.Id, { Id: Number(value) || selected.Id })} />
                  <Field label="Code" value={selected.Code} onChange={(value) => updateStation(selected.Id, { Code: value })} />
                  <label className="field wide">
                    <span>Name</span>
                    <input value={selected.Name} onChange={(event) => updateStation(selected.Id, { Name: event.target.value })} />
                  </label>
                  <Field label="MapX 站名" type="number" value={selected.MapX} onChange={(value) => updateStation(selected.Id, { MapX: roundCoord(value) })} />
                  <Field label="MapY 站名" type="number" value={selected.MapY} onChange={(value) => updateStation(selected.Id, { MapY: roundCoord(value) })} />
                  <Field label="ShowX 点位" type="number" value={selected.ShowX} onChange={(value) => updateStation(selected.Id, { ShowX: roundCoord(value) })} />
                  <Field label="ShowY 点位" type="number" value={selected.ShowY} onChange={(value) => updateStation(selected.Id, { ShowY: roundCoord(value) })} />
                </div>
                <div className="station-bind-config">
                  <span>绑定模式</span>
                  <div className="segmented compact">
                    <button
                      className={selectedBindMode === "center" ? "selected" : ""}
                      onClick={() => updateStation(selected.Id, { BindMode: "center" })}
                    >
                      <Crosshair size={16} />
                      居中绑定
                    </button>
                    <button
                      className={selectedBindMode === "free" ? "selected" : ""}
                      onClick={() => updateStation(selected.Id, { BindMode: "free" })}
                    >
                      <MousePointer2 size={16} />
                      自由点位
                    </button>
                  </div>
                </div>
                <div className="quick-actions">
                  <button
                    onClick={() => updateStation(selected.Id, { MapX: selected.ShowX + 56, MapY: selected.ShowY - 32 })}
                  >
                    <Crosshair size={15} />
                    重置 Map
                  </button>
                  <button disabled={!selectedText} onClick={() => selectedText && bindTextToStation(selected.Id, selectedText)}>
                    <Languages size={15} />
                    {selectedBindMode === "center" ? "绑定并居中" : "绑定文字"}
                  </button>
                  <button
                    onClick={() =>
                      updateStation(selected.Id, {
                        MapX: selected.ShowX,
                        MapY: selected.ShowY,
                        ShowX: selected.MapX,
                        ShowY: selected.MapY,
                      })
                    }
                  >
                    Map / Show 互换
                  </button>
                </div>
                {selectedMeta && (
                  <div className="meta-row">
                  <span>{selectedMeta.kind || "station"}</span>
                    <span>
                      {selectedMeta.ocr?.text
                        ? `OCR ${selectedMeta.ocr.text} ${Math.round((selectedMeta.ocr.score || 0) * 100)}%`
                        : `${Math.round((selectedMeta.confidence || 0) * 100)}%`}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="panel-empty">未选择站点</div>
            )}
            {matchIssues.length > 0 && (
              <div className="match-issues">
                <div className="match-issues-title">
                  <strong>模板匹配提示</strong>
                  <span>{matchIssues.length}</span>
                </div>
                {matchIssues.slice(0, 8).map((issue, index) => (
                  <div key={`${issue.path}-${index}`} className={`match-issue ${issue.severity === "error" ? "error" : ""}`}>
                    <em>{issue.path}</em>
                    <span>{issue.message}</span>
                  </div>
                ))}
                {matchIssues.length > 8 && <small>还有 {matchIssues.length - 8} 条提示未显示，建议导出前先修正站名或删除多余 OCR。</small>}
              </div>
            )}
          </section>

          <section className="ocr-list">
            <div className="panel-title">
              <span>OCR 文字</span>
              <small>{ocrTexts.length}</small>
            </div>
            <div className="ocr-items">
              {ocrTexts.map((item) => (
                <div key={item.id} className="ocr-item-row">
                  <button
                    className={`ocr-item${item.id === selectedTextId ? " selected" : ""}${item.stationLike ? "" : " muted"}`}
                    onClick={(event) => {
                      event.preventDefault();
                      setSelectedTextId(item.id);
                      if (selected) bindTextToStation(selected.Id, item);
                    }}
                    title={`${item.text} (${Math.round(item.score * 100)}%)`}
                  >
                    <Languages size={14} />
                    <span>{item.text}</span>
                    <em>{Math.round(item.score * 100)}%</em>
                  </button>
                  <button className="ocr-delete" onClick={() => removeOcrText(item.id)} title="删除这条 OCR">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {!ocrTexts.length && <div className="panel-empty compact">暂无 OCR 文字</div>}
            </div>
          </section>

          <section className="station-list">
            <div className="panel-title">
              <span>站点列表</span>
              <small>{stations.length}</small>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Id</th>
                    <th>站名</th>
                    <th>Map</th>
                    <th>Show</th>
                  </tr>
                </thead>
                <tbody>
                  {stations.map((station) => (
                    <tr
                      key={station.Id}
                      className={station.Id === selectedId ? "active-row" : ""}
                      onClick={() => setSelectedId(station.Id)}
                    >
                      <td>{station.Id}</td>
                      <td>{station.Name || "未命名"}</td>
                      <td>
                        {station.MapX},{station.MapY}
                      </td>
                      <td>
                        {station.ShowX},{station.ShowY}
                      </td>
                    </tr>
                  ))}
                  {!stations.length && (
                    <tr>
                      <td colSpan="4" className="empty-cell">
                        暂无站点
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </aside>
      </main>

      {unifiedImport && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <section className="template-modal">
            <div className="modal-header">
              <div>
                <strong>统一导入模板</strong>
                <span>
                  {unifiedImport.fileName} · {unifiedFormatLabel(unifiedImport.detected.format)}
                </span>
              </div>
              <button onClick={() => setUnifiedImport(null)}>关闭</button>
            </div>
            <div className="modal-content">
              <div className="sample-panel">
                <div className="modal-section-title">对象预览</div>
                <pre>{JSON.stringify(unifiedImport.sample, null, 2)}</pre>
              </div>
              <div className="rule-panel">
                <div className="modal-section-title">
                  <span>替换规则</span>
                  <button onClick={fillUnifiedDefaultRows}>填充默认映射</button>
                </div>
                <div className="rule-list">
                  {unifiedImport.rows.map((row, index) => (
                    <div className="rule-row" key={row.id}>
                      <span>{index + 1}</span>
                      <select value={row.field} onChange={(event) => updateUnifiedRow(row.id, { field: event.target.value })}>
                        {unifiedFieldOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <input
                        value={row.path}
                        placeholder="MapX / fpoint[0] / a.b.c / Location"
                        onChange={(event) => updateUnifiedRow(row.id, { path: event.target.value })}
                      />
                      <button className="icon-danger" onClick={() => removeUnifiedRow(row.id)} disabled={unifiedImport.rows.length <= 1}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="rule-actions">
                  <button onClick={addUnifiedRow}>
                    <Plus size={15} />
                    新增替换框
                  </button>
                  <button className="primary" onClick={runUnifiedReplacement}>
                    替换
                  </button>
                </div>
                {unifiedImport.errors.length > 0 && (
                  <div className="modal-errors">
                    {unifiedImport.errors.map((error) => (
                      <span key={error}>{error}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {unifiedPreview && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <section className="template-modal preview-modal">
            <div className="modal-header">
              <div>
                <strong>替换结果预览</strong>
                <span>
                  {unifiedPreview.fileName} · 已替换 {unifiedPreview.replaced} 个站点
                </span>
              </div>
              <button onClick={() => setUnifiedPreview(null)}>关闭</button>
            </div>
            <div className="preview-summary">
              <span>{unifiedFormatLabel(unifiedPreview.format)}</span>
              <span>{unifiedPreview.issues.length ? `${unifiedPreview.issues.length} 个匹配提示` : "没有匹配提示"}</span>
            </div>
            <div
              className={`preview-preserved${
                unifiedPreview.issues.some((issue) => issue.preserved) ? " warning" : " success"
              }`}
            >
              {unifiedPreview.issues.some((issue) => issue.preserved) ? (
                <>
                  <strong>
                    未替换并保留原数据（{unifiedPreview.issues.filter((issue) => issue.preserved).length}）
                  </strong>
                  <div>
                    {unifiedPreview.issues
                      .filter((issue) => issue.preserved)
                      .map((issue, index) => (
                        <span key={`${issue.path}-${index}`}>
                          <em>{issue.path}</em>
                          {issue.label}：{issue.message}
                        </span>
                      ))}
                  </div>
                </>
              ) : (
                <strong>全部点均已找到替换数据</strong>
              )}
            </div>
            <pre className="preview-output">{unifiedPreview.previewText}</pre>
            <div className="preview-actions">
              <button onClick={() => setUnifiedPreview(null)}>关闭预览</button>
              <button className="primary" onClick={downloadUnifiedPreview}>
                <Download size={15} />
                下载当前文件
              </button>
            </div>
          </section>
        </div>
      )}

      <footer className="statusbar">
        <span>{status}</span>
        <span>OCR: PaddleOCR 本地模型 {ocrTexts.length ? `${ocrTexts.length} 个文字框` : "待识别"}</span>
      </footer>
    </div>
  );
}
