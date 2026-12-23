// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { Panel } from '../../src/ui/primitives/Panel.jsx';

afterEach(cleanup);

describe('Panel', () => {
  it('is a cut slab with its children, its variant and a passed className', () => {
    render(<Panel variant="inset" className="w-40" data-testid="p">hello</Panel>);
    const el = screen.getByTestId('p');
    expect(el).toHaveTextContent('hello');
    expect(el).toHaveClass('cut', 'cut-inset', 'w-40');
  });
  // cn joins without resolving conflicts, so a replaced default must be ABSENT, not merely outvoted.
  it('a named override replaces the default instead of joining beside it', () => {
    render(<Panel variant="raise" text="text-text-inverse" shadow="shadow-none" data-testid="p">x</Panel>);
    const cls = screen.getByTestId('p').className.split(/\s+/);
    expect(cls.filter((c) => c.startsWith('text-'))).toEqual(['text-text-inverse']);
    expect(cls.filter((c) => c.startsWith('shadow-'))).toEqual(['shadow-none']);
  });
});

import { Button } from '../../src/ui/primitives/Button.jsx';

describe('Button', () => {
  it('renders a real <button>, primary by default', () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' })).toHaveClass('btn', 'btn-primary');
  });
  it('supports variant + size + forwards onClick/disabled', () => {
    let clicked = 0;
    render(<Button variant="danger" size="sm" onClick={() => clicked++}>X</Button>);
    const el = screen.getByRole('button', { name: 'X' });
    expect(el).toHaveClass('btn-danger');
    el.click();
    expect(clicked).toBe(1);
  });
  it('`text` replaces the variant colour, `icon` drops the padding, `size={null}` leaves sizing to className', () => {
    const classes = (name) => screen.getByRole('button', { name }).className.split(/\s+/);
    render(<Button variant="ghost" size="icon" text="text-text-muted" className="w-9 h-9">I</Button>);
    expect(classes('I').filter((c) => /^text-text/.test(c))).toEqual(['text-text-muted']);
    expect(classes('I').filter((c) => /^(p|px|py)-/.test(c))).toEqual(['p-0']);
    render(<Button size={null} className="gap-2 px-2 py-0.5 text-xs">N</Button>);
    expect(classes('N').filter((c) => /^(px|py|gap)-|^text-(xs|sm|base|lg)$/.test(c))).toEqual(['gap-2', 'px-2', 'py-0.5', 'text-xs']);
  });
});

import { Slot } from '../../src/ui/primitives/Slot.jsx';
import { RARITY_FILL } from '../../src/theme/tokens.js';

describe('Slot', () => {
  it('a rarity gives the tile its fill, its edge and its icon colour; gear has its own', () => {
    render(<><Slot rarity="mythic" data-testid="s" /><Slot gear data-testid="g" /><Slot data-testid="e" /></>);
    expect(screen.getByTestId('s').style.getPropertyValue('--edge')).toBe(RARITY_FILL.mythic.ring);
    expect(screen.getByTestId('s').style.getPropertyValue('--fill')).toMatch(/linear-gradient/);
    expect(screen.getByTestId('g').style.getPropertyValue('--edge')).toBe(RARITY_FILL.gear.ring);
    expect(screen.getByTestId('e').getAttribute('style')).toBeNull();
  });
  it('the selected slot is lit', () => {
    render(<Slot rarity="rare" selected data-testid="s">x</Slot>);
    expect(screen.getByTestId('s')).toHaveClass('slot-lit');
  });
  it('`display` replaces the grid default instead of joining beside it', () => {
    render(<Slot display="flex" data-testid="s">x</Slot>);
    const cls = screen.getByTestId('s').className.split(/\s+/);
    expect(cls).toContain('flex');
    expect(cls).not.toContain('grid');
  });
});

import { StatBar } from '../../src/ui/primitives/StatBar.jsx';

describe('StatBar', () => {
  it('clamps fill 0..1 and renders a tabular-nums value', () => {
    render(<StatBar kind="health" value={150} max={100} showValue data-testid="b" />);
    const el = screen.getByTestId('b');
    expect(el.querySelector('[data-fill]')).toHaveStyle({ width: '100%' });
    expect(el).toHaveTextContent('100');
    expect(el.querySelector('.tabular-nums')).toBeTruthy();
  });
  it('kind selects the fill color (mana=info)', () => {
    render(<StatBar kind="mana" value={50} max={100} data-testid="b" />);
    expect(screen.getByTestId('b').querySelector('[data-fill]').className).toMatch(/bg-info/);
  });
  it('renders a leading icon when given', () => {
    render(<StatBar kind="health" icon="health" value={50} max={100} data-testid="b" />);
    expect(screen.getByTestId('b').querySelector('svg')).toBeTruthy();
  });

  // M6 #10 HUD-aliveness: the fill EASES to its new width instead of snapping (a 2026 HUD baseline,
  // applied to every bar -- health/mana/ember/xp). Capture-gated off so the
  // visual gate stays byte-stable (values are frozen in capture, so nothing would animate anyway).
  it('eases the fill width (smooth transition) outside capture mode', () => {
    render(<StatBar kind="health" value={50} max={100} data-testid="b" />);
    expect(screen.getByTestId('b').querySelector('[data-fill]').className).toMatch(/transition-\[width\]/);
  });
});

import { SpellRing } from '../../src/ui/primitives/SpellRing.jsx';

describe('SpellRing', () => {
  it('renders a circular ring; active adds the spell glow', () => {
    render(<SpellRing spell="fire" active keyLabel="Q" data-testid="r"><span>x</span></SpellRing>);
    const el = screen.getByTestId('r');
    expect(el.className).toMatch(/rounded-full/);
    expect(el.getAttribute('style')).toMatch(/spell-fire/);
    expect(el).toHaveTextContent('Q');
  });
});

import { Icon } from '../../src/ui/primitives/Icon.jsx';
import { GLYPHS, ALIAS } from '../../src/ui/primitives/glyphs.js';

describe('Icon', () => {
  it('draws a glyph at its size, and an alias draws the glyph it names', () => {
    render(<><Icon name="sword" size={24} data-testid="i" /><Icon name="weapon" data-testid="w" /></>);
    expect(screen.getByTestId('i')).toHaveAttribute('width', '24');
    expect(screen.getByTestId('i').querySelectorAll('path[d]').length).toBeGreaterThan(0);
    expect(screen.getByTestId('w').innerHTML).toBe(screen.getByTestId('i').innerHTML);
  });
  it('every glyph has something drawn, in a tone the light has, and every alias names a glyph', () => {
    for (const [name, paths] of Object.entries(GLYPHS)) {
      expect(paths.length, name).toBeGreaterThan(0);
      for (const [d, tone] of paths) { expect(d, name).toMatch(/^m/i); expect([1, 2, 3], name).toContain(tone); }
    }
    for (const [alias, name] of Object.entries(ALIAS)) expect(GLYPHS, alias).toHaveProperty(name);
  });
  it('renders nothing (no crash) for an unknown name', () => {
    const { container } = render(<Icon name="totally-unknown" />);
    expect(container.querySelector('svg')).toBeNull();
  });
});

import { Toast } from '../../src/ui/primitives/Toast.jsx';

describe('Toast', () => {
  it('says its message in the colour of its status', () => {
    render(<Toast status="success" data-testid="t">Quest complete!</Toast>);
    const el = screen.getByTestId('t');
    expect(el).toHaveTextContent('Quest complete!');
    expect(el).toHaveClass('notice', 'text-success');
  });
  it('uses role=alert for danger, role=status otherwise', () => {
    const { rerender } = render(<Toast status="danger" data-testid="t">x</Toast>);
    expect(screen.getByTestId('t')).toHaveAttribute('role', 'alert');
    rerender(<Toast status="success" data-testid="t">y</Toast>);
    expect(screen.getByTestId('t')).toHaveAttribute('role', 'status');
  });
  it('`display` and `pad` replace the inline-flex and padding defaults', () => {
    render(<Toast status="warn" display="flex" pad="px-6 py-3" data-testid="t">z</Toast>);
    const cls = screen.getByTestId('t').className.split(/\s+/);
    expect(cls.filter((c) => /^(inline-)?flex$/.test(c))).toEqual(['flex']);
    expect(cls.filter((c) => /^p[xy]-/.test(c))).toEqual(['px-6', 'py-3']);
  });
});
import { LocaleToggle } from '../../src/ui/LocaleToggle.tsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';

describe('LocaleToggle', () => {
  it('toggles the store locale on click', () => {
    useGameStore.getState().setLocale('en');
    render(<LocaleToggle />);
    const btn = screen.getByRole('button');
    btn.click();
    expect(useGameStore.getState().locale).toBe('zh-CN');
  });
});
