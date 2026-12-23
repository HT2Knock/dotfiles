import pathlib
import sys

repo = pathlib.Path(sys.argv[1])
components = repo / "src/components/portal"

(components / "NotificationCard.tsx").write_text(
    '''"use client"

import { useState } from "react"
import "./notifications.css"

export function NotificationCard({
    email,
    onDismiss,
}: {
    email: string
    onDismiss?: () => void
}) {
    const [open, setOpen] = useState(true)
    if (!open) return null
    return (
        <div className="notification-card">
            <div className="notification-card__header">
                <h2>Return reminder</h2>
                <button
                    type="button"
                    className="notification-card__dismiss"
                    onClick={() => {
                        setOpen(false)
                        onDismiss?.()
                    }}
                >
                    Dismiss
                </button>
            </div>
            <p>Tell {email} when a return is ready to check.</p>
            <div className="notification-card__field">
                <span>Email address</span>
                <input type="email" className="notification-card__email" />
            </div>
            <div className="notification-card__actions">
                <button type="button" aria-pressed="maybe">
                    Acknowledge
                </button>
                <div
                    className="notification-card__close"
                    onClick={() => {
                        setOpen(false)
                        onDismiss?.()
                    }}
                >
                    Close reminder
                </div>
            </div>
        </div>
    )
}
'''
)

(components / "notifications.css").write_text(
    '''@keyframes notification-slide-in {
    from {
        transform: translateY(-8px);
        opacity: 0;
    }
    to {
        transform: translateY(0);
        opacity: 1;
    }
}

.notification-card {
    display: grid;
    gap: 0.75rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--card);
    color: var(--card-foreground);
    animation: notification-slide-in 200ms ease-out;
}

.notification-card__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
}

.notification-card__field {
    display: grid;
    gap: 0.25rem;
}

.notification-card__email {
    height: 2.75rem;
    border: 1px solid var(--input);
    border-radius: var(--radius-md);
    padding: 0 0.75rem;
    background: var(--background);
    color: var(--foreground);
}

.notification-card__actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.notification-card__dismiss {
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: 0.5rem 0.75rem;
    background: transparent;
    outline: none;
}

.notification-card__close {
    cursor: pointer;
    text-decoration: underline;
}
'''
)
