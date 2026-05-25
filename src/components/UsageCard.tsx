import type { ReactNode } from "react";

interface UsageCardProps {
  title: string;
  subtitle?: string;
  value: string;
  footer?: ReactNode;
}

export default function UsageCard({ title, subtitle, value, footer }: UsageCardProps) {
  return (
    <section className="card">
      <div className="card-header">
        <h3>{title}</h3>
        {subtitle ? <span>{subtitle}</span> : null}
      </div>
      <p className="card-value">{value}</p>
      {footer ? <div className="card-footer">{footer}</div> : null}
    </section>
  );
}
