"use client";

import { useState } from "react";
import { RollingNumber, TicketButton } from "./motion-primitives";
import styles from "./reference-research-sections.module.css";

export interface PricingTicketPlan {
  id: string;
  name: string;
  priceDisplay: string;
  perMonth: string;
  tagline: string;
  href: string;
  actionLeft: string;
  actionRight: string;
  limits: Array<{ key: string; label: string; value: string }>;
}

/**
 * Interactive dark #232323 ticket-notched pricing card matching contentarchitecture.dev:
 * true CSS radial-gradient semicircular notches, smooth digit-rolling odometer price,
 * numbered deliverables, segmented plan switcher, and ticket-notched CTA with #ff9100 ping.
 */
export function ReferencePricingTicket({
  plans,
  legend,
}: {
  plans: PricingTicketPlan[];
  legend: string;
}) {
  const [selectedId, setSelectedId] = useState(plans[0]?.id ?? "free");
  const active = plans.find((p) => p.id === selectedId) ?? plans[0];

  return (
    <div className={styles.ticketNotched} role="region" aria-label={legend}>
      <div className={styles.ticketPrice}>
        <div className={styles.ticketPriceInner}>
          <p>
            {active.name} {active.perMonth}
          </p>
          <strong className={styles.ticketOdometer}>
            <RollingNumber value={active.priceDisplay} />
          </strong>
        </div>
      </div>

      <div className={styles.ticketDetails}>
        <div>
          <p className={styles.planUse}>{active.tagline}</p>
          <dl className={styles.planLimits}>
            {active.limits.map((item, idx) => (
              <div key={item.key}>
                <dt>
                  <span className={styles.limitIndex}>
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  {item.label}
                </dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={styles.ticketActions}>
          <div className={styles.planTabs} role="tablist" aria-label={legend}>
            {plans.map((plan) => (
              <button
                key={plan.id}
                type="button"
                role="tab"
                aria-selected={plan.id === active.id}
                className={styles.planTabBtn}
                data-active={plan.id === active.id || undefined}
                onClick={() => setSelectedId(plan.id)}
              >
                {plan.name}
              </button>
            ))}
          </div>

          <TicketButton
            href={active.href}
            left={active.actionLeft}
            right={active.actionRight}
            variant="paper"
            showSignal
          />
        </div>
      </div>
    </div>
  );
}
