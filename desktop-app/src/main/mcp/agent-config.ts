import fs from 'fs';
import path from 'path';
import {type AST, parseTOML} from 'toml-eslint-parser';

/**
 * Writes the Responsively MCP server into the config files of AI coding
 * tools. These files belong to other applications, so every write reads the
 * existing content, changes only our own entry, and saves atomically — an
 * unparseable or unexpected file is left alone rather than overwritten.
 */

export const SERVER_KEY = 'responsively';
export const SERVER_COMMAND = 'npx';
export const SERVER_ARGS = ['-y', '@responsively/mcp'];

export type ConfigFormat = 'json' | 'toml';

export interface AgentTool {
  id: string;
  name: string;
  icon: string;
  color: string;
  format: ConfigFormat;
  /** Property that holds the server map. VS Code calls it `servers`. */
  serversKey: string;
  /** Config file, or null when the tool has no known location here. */
  configPath: string | null;
  /** Directory whose presence means the tool is installed. */
  markerPath: string | null;
}

export interface AgentToolState {
  id: string;
  name: string;
  icon: string;
  color: string;
  installed: boolean;
  added: boolean;
  configPath: string | null;
  error?: string;
}

export interface AgentEnv {
  homeDir: string;
  platform: NodeJS.Platform;
  /** %APPDATA% on Windows. */
  appData?: string;
}

const appSupportDir = (env: AgentEnv, name: string): string => {
  if (env.platform === 'darwin') {
    return path.join(env.homeDir, 'Library', 'Application Support', name);
  }
  if (env.platform === 'win32') {
    return path.join(env.appData ?? path.join(env.homeDir, 'AppData', 'Roaming'), name);
  }
  return path.join(env.homeDir, '.config', name);
};

export const getAgentTools = (env: AgentEnv): AgentTool[] => {
  const claudeDir = appSupportDir(env, 'Claude');
  const vsCodeUserDir = path.join(appSupportDir(env, 'Code'), 'User');

  return [
    {
      id: 'claude-desktop',
      name: 'Claude Desktop',
      icon: 'lucide:message-square',
      color: '#d97757',
      format: 'json',
      serversKey: 'mcpServers',
      configPath: path.join(claudeDir, 'claude_desktop_config.json'),
      markerPath: claudeDir,
    },
    {
      id: 'claude-code',
      name: 'Claude Code',
      icon: 'lucide:square-terminal',
      color: '#b85c3e',
      format: 'json',
      serversKey: 'mcpServers',
      configPath: path.join(env.homeDir, '.claude.json'),
      markerPath: path.join(env.homeDir, '.claude'),
    },
    {
      id: 'codex',
      name: 'Codex',
      icon: 'lucide:terminal',
      color: '#10a37f',
      format: 'toml',
      serversKey: 'mcp_servers',
      configPath: path.join(env.homeDir, '.codex', 'config.toml'),
      markerPath: path.join(env.homeDir, '.codex'),
    },
    {
      id: 'cursor',
      name: 'Cursor',
      icon: 'lucide:mouse-pointer-2',
      color: '#4f46e5',
      format: 'json',
      serversKey: 'mcpServers',
      configPath: path.join(env.homeDir, '.cursor', 'mcp.json'),
      markerPath: path.join(env.homeDir, '.cursor'),
    },
    {
      id: 'vscode',
      name: 'VS Code',
      icon: 'lucide:code',
      color: '#007acc',
      format: 'json',
      serversKey: 'servers',
      configPath: path.join(vsCodeUserDir, 'mcp.json'),
      markerPath: vsCodeUserDir,
    },
  ];
};

const exists = (target: string | null): boolean => target !== null && fs.existsSync(target);

const readJson = (file: string): Record<string, unknown> | null => {
  if (!fs.existsSync(file)) {
    return {};
  }
  const raw = fs.readFileSync(file, 'utf-8').trim();
  if (raw === '') {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Someone else's malformed config: refuse rather than clobber it.
    return null;
  }
};

/**
 * Write via a temp file so a crash can't truncate someone's config. The rename
 * replaces the file, so follow symlinks and carry over the permissions: these
 * configs can hold credentials.
 */
const writeAtomic = (file: string, contents: string): void => {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const existing = fs.statSync(file, {throwIfNoEntry: false});
  const target = existing ? fs.realpathSync(file) : file;
  const mode = existing && existing.mode & 0o777;
  const tmp = `${target}.responsively.tmp`;
  fs.writeFileSync(tmp, contents, {encoding: 'utf-8', mode});
  if (mode !== undefined) {
    // The mode above is subject to the umask and ignored for a leftover file.
    fs.chmodSync(tmp, mode);
  }
  fs.renameSync(tmp, target);
};

// Use parsed table locations so examples in multiline strings are never treated as
// headers. Keep the source text for everything outside the server's own tables.
const parseTomlEntry = (raw: string, serversKey: string) => {
  let document: AST.TOMLProgram;
  try {
    document = parseTOML(raw);
  } catch {
    return null;
  }

  const tables = document.body[0].body.filter(
    (node): node is AST.TOMLTable =>
      node.type === 'TOMLTable' &&
      node.resolvedKey[0] === serversKey &&
      node.resolvedKey[1] === SERVER_KEY
  );
  return {tables, added: tables.some((table) => table.resolvedKey.length === 2)};
};

const tomlAddEntry = (raw: string, serversKey: string): string => {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const block = [
    `[${serversKey}.${SERVER_KEY}]`,
    `command = "${SERVER_COMMAND}"`,
    `args = [${SERVER_ARGS.map((a) => `"${a}"`).join(', ')}]`,
    '',
  ].join(eol);
  if (!raw) return block;
  const base = raw.endsWith('\n') ? raw : raw + eol;
  return base + eol + block;
};

const tomlRemoveEntry = (raw: string, tables: readonly AST.TOMLTable[]): string => {
  // Keep each line ending intact. Work backwards so removing tool approval
  // tables doesn't shift the locations of earlier tables.
  const lines = raw.split(/(?<=\n)/);
  for (const {loc} of [...tables].reverse()) {
    let start = loc.start.line - 1;
    let end = loc.end.line;
    // Remove one adjacent separator without collapsing blank lines elsewhere.
    if (lines[end]?.trim() === '') {
      end++;
    } else if (end === lines.length && lines[start - 1]?.trim() === '') {
      start--;
    }
    lines.splice(start, end - start);
  }
  return lines.join('');
};

const jsonHasEntry = (config: Record<string, unknown>, serversKey: string): boolean => {
  const servers = config[serversKey];
  return typeof servers === 'object' && servers !== null && SERVER_KEY in servers;
};

export const isToolAdded = (tool: AgentTool): boolean => {
  if (tool.configPath === null || !fs.existsSync(tool.configPath)) {
    return false;
  }
  if (tool.format === 'toml') {
    const raw = fs.readFileSync(tool.configPath, 'utf-8');
    return parseTomlEntry(raw, tool.serversKey)?.added ?? false;
  }
  const config = readJson(tool.configPath);
  return config !== null && jsonHasEntry(config, tool.serversKey);
};

export const listAgentTools = (env: AgentEnv): AgentToolState[] =>
  getAgentTools(env).map((tool) => ({
    id: tool.id,
    name: tool.name,
    icon: tool.icon,
    color: tool.color,
    configPath: tool.configPath,
    installed: exists(tool.markerPath) || exists(tool.configPath),
    added: isToolAdded(tool),
  }));

export const setToolEntry = (
  env: AgentEnv,
  toolId: string,
  add: boolean
): AgentToolState | {error: string} => {
  const tool = getAgentTools(env).find((t) => t.id === toolId);
  if (tool === undefined || tool.configPath === null) {
    return {error: `Unknown tool: ${toolId}`};
  }

  if (tool.format === 'toml') {
    const raw = fs.existsSync(tool.configPath) ? fs.readFileSync(tool.configPath, 'utf-8') : '';
    const entry = parseTomlEntry(raw, tool.serversKey);
    if (!entry) {
      return {error: `${tool.name}'s config file isn't valid TOML — left untouched.`};
    }
    const next = add
      ? entry.added
        ? raw
        : tomlAddEntry(raw, tool.serversKey)
      : tomlRemoveEntry(raw, entry.tables);
    if (next !== raw) {
      // An inline or dotted definition can conflict with the table we'd append.
      if (parseTomlEntry(next, tool.serversKey)?.added !== add) {
        return {error: `Couldn't safely update ${tool.name}'s config file — left untouched.`};
      }
      writeAtomic(tool.configPath, next);
    }
  } else {
    const config = readJson(tool.configPath);
    if (config === null) {
      return {error: `${tool.name}'s config file isn't valid JSON — left untouched.`};
    }
    const servers =
      typeof config[tool.serversKey] === 'object' && config[tool.serversKey] !== null
        ? {...(config[tool.serversKey] as Record<string, unknown>)}
        : {};
    if (add) {
      servers[SERVER_KEY] = {command: SERVER_COMMAND, args: SERVER_ARGS};
    } else {
      delete servers[SERVER_KEY];
    }
    writeAtomic(
      tool.configPath,
      `${JSON.stringify({...config, [tool.serversKey]: servers}, null, 2)}\n`
    );
  }

  return {
    id: tool.id,
    name: tool.name,
    icon: tool.icon,
    color: tool.color,
    configPath: tool.configPath,
    installed: true,
    added: isToolAdded(tool),
  };
};
