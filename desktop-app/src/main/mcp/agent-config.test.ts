import fs from 'fs';
import os from 'os';
import path from 'path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {AgentEnv, listAgentTools, setToolEntry} from './agent-config';

let homeDir: string;
const env = (): AgentEnv => ({homeDir, platform: 'darwin'});

const cursorConfig = () => path.join(homeDir, '.cursor', 'mcp.json');
const codexConfig = () => path.join(homeDir, '.codex', 'config.toml');
const vscodeConfig = () =>
  path.join(homeDir, 'Library', 'Application Support', 'Code', 'User', 'mcp.json');

const write = (file: string, contents: string) => {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, contents, 'utf-8');
};

beforeEach(() => {
  homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-config-'));
});

afterEach(() => {
  fs.rmSync(homeDir, {recursive: true, force: true});
});

describe('listAgentTools', () => {
  it('reports tools as not installed when nothing is on disk', () => {
    const tools = listAgentTools(env());
    expect(tools).toHaveLength(5);
    expect(tools.every((t) => !t.installed)).toBe(true);
    expect(tools.every((t) => !t.added)).toBe(true);
  });

  it('detects an installed tool by its config directory', () => {
    fs.mkdirSync(path.join(homeDir, '.cursor'), {recursive: true});
    const cursor = listAgentTools(env()).find((t) => t.id === 'cursor');
    expect(cursor?.installed).toBe(true);
    expect(cursor?.added).toBe(false);
  });
});

describe('setToolEntry (JSON tools)', () => {
  it('adds the server without disturbing existing config', () => {
    write(
      cursorConfig(),
      JSON.stringify({mcpServers: {other: {command: 'foo'}}, somethingElse: 42}, null, 2)
    );

    setToolEntry(env(), 'cursor', true);

    const config = JSON.parse(fs.readFileSync(cursorConfig(), 'utf-8'));
    expect(config.mcpServers.responsively).toEqual({
      command: 'npx',
      args: ['-y', '@responsively/mcp'],
    });
    // Untouched neighbours.
    expect(config.mcpServers.other).toEqual({command: 'foo'});
    expect(config.somethingElse).toBe(42);
  });

  it('creates the file when it does not exist yet', () => {
    setToolEntry(env(), 'cursor', true);
    const config = JSON.parse(fs.readFileSync(cursorConfig(), 'utf-8'));
    expect(config.mcpServers.responsively).toBeDefined();
  });

  it('removes only our entry', () => {
    write(cursorConfig(), JSON.stringify({mcpServers: {other: {command: 'foo'}}}, null, 2));
    setToolEntry(env(), 'cursor', true);
    setToolEntry(env(), 'cursor', false);

    const config = JSON.parse(fs.readFileSync(cursorConfig(), 'utf-8'));
    expect(config.mcpServers.responsively).toBeUndefined();
    expect(config.mcpServers.other).toEqual({command: 'foo'});
  });

  it('refuses to touch a malformed config', () => {
    write(cursorConfig(), '{ this is not json');
    const result = setToolEntry(env(), 'cursor', true);
    expect(result).toHaveProperty('error');
    expect(fs.readFileSync(cursorConfig(), 'utf-8')).toBe('{ this is not json');
  });

  it('uses the servers key for VS Code', () => {
    setToolEntry(env(), 'vscode', true);
    const config = JSON.parse(fs.readFileSync(vscodeConfig(), 'utf-8'));
    expect(config.servers.responsively).toBeDefined();
    expect(config.mcpServers).toBeUndefined();
  });

  it('is idempotent', () => {
    setToolEntry(env(), 'cursor', true);
    setToolEntry(env(), 'cursor', true);
    const config = JSON.parse(fs.readFileSync(cursorConfig(), 'utf-8'));
    expect(Object.keys(config.mcpServers)).toEqual(['responsively']);
  });

  it.skipIf(process.platform === 'win32')('keeps the permissions of an existing config', () => {
    write(cursorConfig(), '{}');
    fs.chmodSync(cursorConfig(), 0o600);

    setToolEntry(env(), 'cursor', true);

    expect((fs.statSync(cursorConfig()).mode & 0o777).toString(8)).toBe('600');
  });

  it.skipIf(process.platform === 'win32')('writes through a symlinked config', () => {
    const target = path.join(homeDir, 'dotfiles', 'mcp.json');
    write(target, '{}');
    fs.mkdirSync(path.dirname(cursorConfig()), {recursive: true});
    fs.symlinkSync(target, cursorConfig());

    setToolEntry(env(), 'cursor', true);

    expect(fs.lstatSync(cursorConfig()).isSymbolicLink()).toBe(true);
    const config = JSON.parse(fs.readFileSync(target, 'utf-8'));
    expect(config.mcpServers.responsively).toBeDefined();
  });
});

describe('setToolEntry (Codex TOML)', () => {
  it('appends a section and keeps existing content', () => {
    write(codexConfig(), 'model = "o3"\n\n[mcp_servers.other]\ncommand = "foo"\n');

    setToolEntry(env(), 'codex', true);

    const raw = fs.readFileSync(codexConfig(), 'utf-8');
    expect(raw).toContain('model = "o3"');
    expect(raw).toContain('[mcp_servers.other]');
    expect(raw).toContain('[mcp_servers.responsively]');
    expect(raw).toContain('command = "npx"');
    expect(raw).toContain('args = ["-y", "@responsively/mcp"]');
  });

  it('does not duplicate the section', () => {
    setToolEntry(env(), 'codex', true);
    setToolEntry(env(), 'codex', true);
    const raw = fs.readFileSync(codexConfig(), 'utf-8');
    expect(raw.match(/\[mcp_servers\.responsively\]/g)).toHaveLength(1);
  });

  it('removes only our section', () => {
    write(codexConfig(), 'model = "o3"\n\n[mcp_servers.other]\ncommand = "foo"\n');
    setToolEntry(env(), 'codex', true);
    setToolEntry(env(), 'codex', false);

    const raw = fs.readFileSync(codexConfig(), 'utf-8');
    expect(raw).not.toContain('responsively');
    expect(raw).toContain('model = "o3"');
    expect(raw).toContain('[mcp_servers.other]');
    expect(raw).toContain('command = "foo"');
  });

  it('removes the tables that Codex adds inside our section', () => {
    setToolEntry(env(), 'codex', true);
    const added = fs.readFileSync(codexConfig(), 'utf-8');
    const approval =
      '[mcp_servers.responsively.tools.take_screenshot]\napproval_mode = "approve"\n';
    const other = '[mcp_servers.other]\ncommand = "foo"\n\n[mcp_servers.other.env]\nA = "1"\n';
    write(codexConfig(), `${added}\n${approval}\n${other}\n${approval.replace('take_', 'x_')}`);

    setToolEntry(env(), 'codex', false);

    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(other);
  });

  it.each(['[mcp_servers.responsively] # design', '[ mcp_servers . "responsively" ]'])(
    'recognizes its section written as %s',
    (header) => {
      const config = `model = "o3"\n\n${header}\ncommand = "npx"\n`;
      write(codexConfig(), config);

      setToolEntry(env(), 'codex', true);
      expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(config);

      setToolEntry(env(), 'codex', false);
      expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe('model = "o3"\n');
    }
  );

  it('keeps a server whose name only starts like ours', () => {
    const config = '[mcp_servers.responsively-beta]\ncommand = "foo"\n';
    write(codexConfig(), config);
    setToolEntry(env(), 'codex', false);
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(config);
  });

  it.each(['"""', "'''"])('ignores example tables inside %s instructions', (quotes) => {
    const config = [
      `developer_instructions = ${quotes}`,
      '[mcp_servers.responsively] # example',
      '',
      '',
      '[mcp_servers.responsively.env]',
      quotes,
      'model = "o3"',
      '',
    ].join('\n');
    write(codexConfig(), config);

    expect(listAgentTools(env()).find((t) => t.id === 'codex')?.added).toBe(false);
    setToolEntry(env(), 'codex', true);
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toContain('\ncommand = "npx"');
    setToolEntry(env(), 'codex', false);
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(config);
  });

  it('removes a multiline value containing a header along with its own table', () => {
    const ours = '[mcp_servers.responsively]\ncommand = "npx"\n';
    const description = '[mcp_servers.responsively.env]\nDOC = """\n[mcp_servers.other]\n"""\n';
    const other = '# Keep this comment\n[mcp_servers.other]\ncommand = "foo"\n';
    write(codexConfig(), ours + description + other);

    setToolEntry(env(), 'codex', false);
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(other);
  });

  it('recognizes commented headers and removes approvals in a CRLF file', () => {
    const other = '[mcp_servers.other]\r\ncommand = "foo"\r\n';
    const config =
      '[mcp_servers."responsively"] # design\r\ncommand = "npx"\r\n' +
      '[mcp_servers.responsively.tools.take_screenshot] # remember\r\napproval_mode = "approve"\r\n' +
      other;
    write(codexConfig(), config);

    setToolEntry(env(), 'codex', true);
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(config);
    setToolEntry(env(), 'codex', false);
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(other);
  });

  it('leaves malformed TOML untouched when adding or removing', () => {
    const config = 'developer_instructions = """\n[mcp_servers.responsively]\n';
    write(codexConfig(), config);

    for (const add of [true, false]) {
      expect(setToolEntry(env(), 'codex', add)).toHaveProperty('error');
      expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(config);
    }
  });

  it('will not append a duplicate table over an existing inline definition', () => {
    const config = 'mcp_servers.responsively = { command = "custom" }\n';
    write(codexConfig(), config);

    expect(setToolEntry(env(), 'codex', true)).toHaveProperty('error');
    expect(fs.readFileSync(codexConfig(), 'utf-8')).toBe(config);
  });

  it('round-trips through the reported state', () => {
    setToolEntry(env(), 'codex', true);
    expect(listAgentTools(env()).find((t) => t.id === 'codex')?.added).toBe(true);
    setToolEntry(env(), 'codex', false);
    expect(listAgentTools(env()).find((t) => t.id === 'codex')?.added).toBe(false);
  });
});
