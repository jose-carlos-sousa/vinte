import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="page">
      <section className="empty-state card not-found">
        <p className="eyebrow">Erro 404</p>
        <h1>Página não encontrada</h1>
        <p>O endereço que seguiste não existe ou mudou de sítio.</p>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={17} aria-hidden="true" /> Voltar ao Quick
        </Link>
      </section>
    </div>
  );
}
