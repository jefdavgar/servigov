import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AiTag,
  AppShell,
  Bubble,
  Button,
  Checkbox,
  CodeInput,
  Dialog,
  Dots,
  FaceRating,
  EmptyState,
  ErrorState,
  OfflineBanner,
  Gauge,
  IconButton,
  ListRow,
  Moment,
  ProgressBar,
  Segmented,
  SelectField,
  Stepper,
  Switch,
  TextArea,
  Toast,
  tokens,
} from '../src';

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

  it('Bubble muestra el nombre del personaje sin marca IA; AiTag sigue para la evaluación', () => {
    render(
      <Bubble from="ai" author="Sofía">
        Hola, soy Sofía.
      </Bubble>,
    );
    expect(screen.getByText('Sofía')).toBeTruthy();
    expect(screen.queryByText('IA')).toBeNull();
    render(<AiTag />);
    expect(screen.getAllByText('IA')).toHaveLength(1);
    expect(screen.getByText('inteligencia artificial')).toBeTruthy();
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

  it('AppShell pinta el pie de la barra lateral', () => {
    render(
      <AppShell navLabel="Portal" nav={[]} sideFooter={<p>Sofía</p>}>
        <p>contenido</p>
      </AppShell>,
    );
    expect(screen.getByText('Sofía')).toBeTruthy();
  });
});

describe('componentes del paso 4 a 6', () => {
  it('Dialog: foco adentro, Escape cierra y devuelve el foco', async () => {
    const user = userEvent.setup();
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Abrir</Button>
          <Dialog open={open} onClose={() => setOpen(false)} title="Invitar servidores" footer={<Button>Enviar</Button>}>
            <TextArea label="Nota" />
          </Dialog>
        </>
      );
    }
    render(<Demo />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Invitar servidores' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab();
    await user.tab();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('Segmented: radiogroup con flechas', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Segmented
        label="Decisión"
        value="confirma"
        onChange={onChange}
        options={[
          { value: 'confirma', label: 'Confirmar la IA' },
          { value: 'ajusta', label: 'Ajustar' },
        ]}
      />,
    );
    const on = screen.getByRole('radio', { name: 'Confirmar la IA' });
    expect(on.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Ajustar' }).tabIndex).toBe(-1);
    on.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('ajusta');
  });

  it('Checkbox, Switch, TextArea y SelectField tienen nombre accesible', async () => {
    const user = userEvent.setup();
    const onCheck = vi.fn();
    const onSwitch = vi.fn();
    const areaRef = createRef<HTMLTextAreaElement>();
    render(
      <>
        <Checkbox label="Autorizo el tratamiento de mis datos" checked={false} onChange={onCheck} error="Falta autorizar" />
        <Switch label="Recordatorios" checked onChange={onSwitch} />
        <TextArea label="Comentario para el servidor" ref={areaRef} />
        <SelectField label="Canal" options={[{ value: 'presencial', label: 'Presencial' }]} />
      </>,
    );
    await user.click(screen.getByRole('checkbox', { name: 'Autorizo el tratamiento de mis datos' }));
    expect(onCheck).toHaveBeenCalledWith(true);
    expect(screen.getByRole('alert').textContent).toBe('Falta autorizar');
    const sw = screen.getByRole('switch', { name: 'Recordatorios' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await user.click(sw);
    expect(onSwitch).toHaveBeenCalledWith(false);
    expect(screen.getByRole('textbox', { name: 'Comentario para el servidor' }).tagName).toBe('TEXTAREA');
    expect(areaRef.current).toBe(screen.getByRole('textbox', { name: 'Comentario para el servidor' }));
    expect(screen.getByRole('combobox', { name: 'Canal' })).toBeTruthy();
  });

  it('Gauge, Moment, Stepper, Dots, ListRow, IconButton, Toast y ProgressBar con sufijo', () => {
    render(
      <>
        <Gauge value={86} label="Propuesta de la IA" />
        <Moment t="0:48" tipo="mejorar" frase="Eso sale en tres días." nota="Confirma el plazo." />
        <Stepper steps={['Clase', 'Contexto', 'Conversación', 'Devolución']} current={2} />
        <Dots count={3} index={1} />
        <ListRow kind="quiz" title="Comprueba lo aprendido" subtitle="3 preguntas" status="hecha" />
        <IconButton label="Enviar" icon={<span>→</span>} variant="cta" />
        <Toast open>Invitación lista.</Toast>
        <ProgressBar value={92} label="Empatía" suffix="" />
      </>,
    );
    expect(screen.getByRole('img', { name: 'Propuesta de la IA: 86 de 100' })).toBeTruthy();
    expect(screen.getByText('Para mejorar en el minuto')).toBeTruthy();
    expect(screen.getByText('Conversación').getAttribute('aria-current')).toBe('step');
    expect(screen.getByText('Paso 2 de 3')).toBeTruthy();
    expect(screen.getByText('Comprueba lo aprendido')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Invitación lista.');
    expect(screen.getByText('92')).toBeTruthy();
  });
});

describe('M24 · estados', () => {
  it('EmptyState: título con su nivel, ícono oculto al lector, frase y una salida', () => {
    render(
      <EmptyState icon={<svg data-testid="ico" />} title="Aún no tienes certificados" level={2} action={<a href="/app">Seguir mi ruta</a>}>
        Termina tu primera unidad y aquí aparece el primero.
      </EmptyState>,
    );
    const h = screen.getByRole('heading', { level: 2, name: 'Aún no tienes certificados' });
    const box = h.closest('.sg-empty')!;
    expect(box.className).not.toContain('sg-empty--error');
    expect(screen.getByTestId('ico').parentElement!.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Termina tu primera unidad y aquí aparece el primero.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Seguir mi ruta' }).getAttribute('href')).toBe('/app');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ErrorState se anuncia como alerta, con tono de error y título de página', () => {
    render(<ErrorState title="No encontramos esta página" level={1} action={<a href="/">Ir al inicio</a>} />);
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('sg-empty--error');
    expect(screen.getByRole('heading', { level: 1, name: 'No encontramos esta página' })).toBeTruthy();
  });

  it('OfflineBanner aparece con el evento offline y se va con online', () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<OfflineBanner />);
    expect(screen.queryByRole('alert')).toBeNull();
    spy.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('alert').textContent).toContain('Sin conexión');
    spy.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    spy.mockRestore();
  });
});

describe('FaceRating', () => {
  it('cinco caritas de un toque, una sola parada de tabulación y flechas', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FaceRating label="¿Cómo te fue?" value={null} onChange={onChange} />);
    const group = screen.getByRole('radiogroup', { name: '¿Cómo te fue?' });
    const faces = screen.getAllByRole('radio');
    expect(faces).toHaveLength(5);
    expect(faces.filter((f) => f.tabIndex === 0)).toHaveLength(1);
    expect(group.contains(document.activeElement)).toBe(false);
    faces[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(faces[1]);
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: 'Muy bien' }));
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it('marca la elegida y se puede deshabilitar', () => {
    render(<FaceRating label="Califica" value={4} onChange={() => {}} disabled />);
    const on = screen.getByRole('radio', { name: 'Bien' });
    expect(on.getAttribute('aria-checked')).toBe('true');
    expect((on as HTMLButtonElement).disabled).toBe(true);
  });
});
