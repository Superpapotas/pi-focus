import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { Text, truncateToWidth } from '@earendil-works/pi-tui';

const modes = ['focus', 'minimal', 'full'] as const;
type Mode = typeof modes[number];
const empty = { render: () => [], invalidate() {} };
const clean = (s: string) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').trim();
function row(value: string) {
  return { render: (width: number) => [truncateToWidth(value, width)], invalidate() {} };
}

type Call = { id: string; name: string; arguments: Record<string, unknown> };
type Group = {
  calls: { id: string; name: string; file?: string }[];
  finished: Map<string, boolean>;
  refresh?: () => void;
};

function summary(group: Group) {
  const counts = new Map<string, number>();
  const files = new Set<string>();
  let total = 0;
  for (const call of group.calls) {
    if (group.finished.get(call.id) !== true) continue;
    total++;
    const name = call.name.startsWith('mcp__') ? call.name.split('__')[1] : call.name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (call.file) files.add(call.file);
  }
  const parts = [...counts].map(([name, n]) => `${n} ${name}`);
  if (files.size) parts.push([...files].join(', '));
  if (group.calls.length > 1) parts.unshift(`${total} ${total === 1 ? 'acción' : 'acciones'}`);
  return total ? clean(parts.join(' · ')) : '';
}

export default function focus(pi: ExtensionAPI) {
  pi.registerCapabilities?.({ messagesReadOnly: true });
  const config = join(getAgentDir(), 'pi-focus-mode');
  let mode: Mode = 'focus';
  try {
    const saved = readFileSync(config, 'utf8').trim();
    mode = modes.find(m => m === saved) ?? mode;
  } catch { /* First run. */ }
  let interactive = false;
  const groups = new Map<string, Group>();
  function index(calls: Call[]) {
    if (!calls.length) return;
    // Keep only display metadata. Never retain command strings or file contents.
    const group: Group = {
      calls: calls.map(({ id, name, arguments: args }) => ({
        id, name, file: ['edit', 'write'].includes(name) && typeof args?.path === 'string' ? basename(args.path) : undefined,
      })),
      finished: new Map(),
    };
    for (const call of calls) groups.set(call.id, group);
  }
  function restore(ctx: ExtensionContext) {
    groups.clear();
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type !== 'message') continue;
      const m = entry.message;
      if (m.role === 'assistant') index(m.content.filter(b => b.type === 'toolCall'));
      if (m.role === 'toolResult') groups.get(m.toolCallId)?.finished.set(m.toolCallId, !m.isError);
    }
  }
  pi.on('session_start', (_, ctx) => {
    interactive = ctx.mode === 'tui';
    if (interactive) restore(ctx);
  });
  pi.on('session_tree', (_, ctx) => { if (interactive) restore(ctx); });
  pi.on('session_shutdown', () => { groups.clear(); interactive = false; });
  pi.on('message_end', ({ message: m }) => {
    if (!interactive) return;
    if (m.role === 'assistant') index(m.content.filter(b => b.type === 'toolCall'));
    if (m.role === 'toolResult') {
      const group = groups.get(m.toolCallId);
      if (!group) return;
      group.finished.set(m.toolCallId, !m.isError);
      group.refresh?.();
      if (group.finished.size === group.calls.length) group.refresh = undefined;
    }
  });

  pi.registerMarkdownTransformer(md => {
    if (!interactive || mode === 'full') return md;
    if (mode === 'minimal') return '';
    const last = md.trimEnd().split('\n').pop()?.trim();
    return last ? `◇ ${last}` : '';
  }, { messageTypes: ['assistant-thinking'] });

  pi.registerToolRenderer((name, next) => {
    const base = next();
    return {
      renderShell: 'self',
      renderCall(args, theme, c) {
        if (!interactive || mode === 'full' || c.expanded) {
          return base?.renderCall?.(args, theme, { ...c, lastComponent: undefined }) ?? new Text(theme.fg('toolTitle', name) + ' ' + JSON.stringify(args), 0, 0);
        }
        const group = groups.get(c.toolCallId);
        const last = group?.calls.at(-1)?.id === c.toolCallId;
        const lines: string[] = [];
        if (mode === 'focus' && group && last) {
          if (group.finished.size === group.calls.length) {
            const label = summary(group);
            if (label) lines.push(theme.fg('dim', ` ✓ ${label}`));
          } else {
            group.refresh = c.invalidate;
            const pending = group.calls.find(call => !group.finished.has(call.id));
            if (pending) lines.push(theme.fg('muted', ` … ${clean(pending.name)} · ${group.finished.size}/${group.calls.length}`));
          }
        }
        if (c.isError) lines.push(theme.fg('error', ` ✗ ${clean(name)}`));
        if (!lines.length) return empty;
        return { render: width => lines.map(line => truncateToWidth(line, width)), invalidate() {} };
      },
      renderResult(result, options, theme, c) {
        if (!interactive || mode === 'full' || c.expanded) {
          return base?.renderResult?.(result, options, theme, { ...c, lastComponent: undefined }) ?? new Text(result.content.filter(b => b.type === 'text').map(b => b.text).join('\n'), 0, 0);
        }
        if (c.isError) {
          const text = result.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
          return new Text(theme.fg('error', text.trim() || 'Error'), 1, 0);
        }
        if (mode === 'minimal' || options.isPartial) return empty;
        if (!groups.has(c.toolCallId)) return row(theme.fg('dim', ` ✓ ${clean(name)}`));
        return empty;
      },
    };
  });

  function change(ctx: ExtensionContext, target: Mode) {
    try { writeFileSync(config, target + '\n', { mode: 0o600 }); }
    catch { ctx.ui.notify('No se pudo guardar la vista.', 'warning'); }
    mode = target;
    // Invalidate Markdown too: toggling tool expansion alone leaves old thinking on screen.
    if (ctx.ui.getToolsExpanded()) ctx.ui.setToolsExpanded(false);
    ctx.ui.setWidget('pi-focus-refresh', tui => {
      tui.invalidate();
      tui.requestRender();
      return empty;
    });
    ctx.ui.setWidget('pi-focus-refresh', undefined);
    ctx.ui.notify(`Pi Focus · ${mode}`);
  }
  pi.registerCommand('focus', {
    description: 'Vista de conversación: focus | minimal | full',
    async handler(args, ctx) {
      if (!interactive) return;
      const choice = args.trim() || await ctx.ui.select('Pi Focus', [...modes]);
      if (!choice) return;
      const target = modes.find(m => m === choice);
      if (target) change(ctx, target);
      else ctx.ui.notify('/focus focus | minimal | full', 'warning');
    },
  });
  pi.registerShortcut('ctrl+alt+f', {
    description: 'Cambiar vista de Pi Focus',
    handler(ctx) { if (interactive) change(ctx, modes[(modes.indexOf(mode) + 1) % modes.length]); },
  });
}
