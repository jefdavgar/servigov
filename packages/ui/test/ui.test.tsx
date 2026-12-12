import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiTag, AppShell, Bubble, Button, CodeInput, ProgressBar, tokens } from '../src';

afterEach(cleanup);

describe('tokens', () => {
  it('tokens.ts y tokens.css tienen los mismos nombres y valores', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/tokens.css'), 'utf8');
    const fromCss = Object.fromEntries([...css.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]));
    expect(fromCss).toEqual(tokens);
  });
});

describe('componentes', () => {
  it('Button primario usa la variante y es un botón', () => {
    render(<Button>Entrar</Button>);
    const b = screen.getByRole('button', { name: 'Entrar' });
    expect(b.className).toContain('sg-btn--primary');
    expect(b.getAttribute('type')).toBe('button');
  });

  it('AiTag dice IA de forma visible y accesible', () => {
    render(
      <Bubble from="ai" author="Sofía">
        Hola, soy Sofía.
      </Bubble>,
    );
    expect(screen.getByText('IA')).toBeTruthy();
    expect(screen.getByText('inteligencia artificial')).toBeTruthy();
    render(<AiTag />);
    expect(screen.getAllByText('IA')).toHaveLength(2);
  });

  it('ProgressBar expone el valor', () => {
    render(<ProgressBar value={42.4} label="Avance de la ruta" />);
    expect(screen.getByRole('progressbar', { name: 'Avance de la ruta' }).getAttribute('aria-valuenow')).toBe('42');
  });

  it('CodeInput: escribir, pegar y borrar', async () => {
    const onComplete = vi.fn();
    function Demo() {
      const [v, setV] = useState('');
      return <CodeInput value={v} onChange={setV} onComplete={onComplete} />;
    }
    const user = userEvent.setup();
    render(<Demo />);
    const cells = screen.getAllByRole('textbox');
    expect(cells).toHaveLength(6);
    await user.click(cells[0]!);
    await user.keyboard('12');
    expect(cells.map((c) => (c as HTMLInputElement).value).join('')).toBe('12');
    await user.keyboard('{Backspace}');
    expect(cells.map((c) => (c as HTMLInputElement).value).join('')).toBe('1');
    fireEvent.paste(cells[1]!, { clipboardData: { getData: () => '23456' } });
    expect(cells.map((c) => (c as HTMLInputElement).value).join('')).toBe('123456');
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('AppShell marca la página actual', () => {
    render(
      <AppShell navLabel="Portal" nav={[{ href: '/app', label: 'Mi ruta', active: true }, { href: '/app/avance', label: 'Mi avance' }]}>
        <p>contenido</p>
      </AppShell>,
    );
    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current.every((a) => a.textContent === 'Mi ruta')).toBe(true);
    expect(screen.getByRole('main').id).toBe('contenido');
  });
});
