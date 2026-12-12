import { Avatar, Card, SofiaAvatar } from '@servigov/ui';

/** Tarjeta de Sofía en la barra lateral (D03-D07): siempre dice que es IA. */
export function SofiaSideCard() {
  return (
    <Card tone="ai" className="sofia-side">
      <div className="row-center">
        <SofiaAvatar size={40} decorative />
        <div>
          <b className="sg-t-s">Sofía</b>
          <p className="sg-t-s sofia-side__role">Tutora con IA · voz con IA</p>
        </div>
      </div>
      <p className="sg-t-s sg-muted">Te acompaña en cada clase y práctica. Siempre te dice que es una IA.</p>
    </Card>
  );
}

export function PersonSideCard({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="row-center person-side">
      <Avatar name={name} size={40} decorative />
      <div>
        <b className="sg-t-s">{name}</b>
        <p className="sg-t-s sg-muted">{detail}</p>
      </div>
    </div>
  );
}
