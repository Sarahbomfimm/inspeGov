import { useEffect, useRef, type FormEvent } from 'react'

export interface ReinspectionClosingModalItem {
    id: string
    label: string
    meta?: string
}

interface ReinspectionClosingModalProps {
    isOpen: boolean
    moduleLabel: 'Qualidade' | 'Governança'
    uh: string
    subtitle?: string
    items?: ReinspectionClosingModalItem[]
    originalNote?: string
    value: string
    isSaving?: boolean
    confirmLabel?: string
    cancelLabel?: string
    onChange: (value: string) => void
    onConfirm: () => void
    onCancel: () => void
}

export function ReinspectionClosingModal({
    isOpen,
    moduleLabel,
    uh,
    subtitle,
    items = [],
    originalNote,
    value,
    isSaving = false,
    confirmLabel = 'Salvar fechamento',
    cancelLabel = 'Voltar',
    onChange,
    onConfirm,
    onCancel,
}: ReinspectionClosingModalProps) {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null)

    useEffect(() => {
        if (!isOpen) return
        const timer = window.setTimeout(() => {
            textareaRef.current?.focus()
        }, 40)

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isSaving) {
                onCancel()
            }
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => {
            window.clearTimeout(timer)
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [isOpen, isSaving, onCancel])

    if (!isOpen) return null

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (isSaving) return
        onConfirm()
    }

    return (
        <div
            className="modal-overlay reinspection-closing-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reinspection-closing-title"
        >
            <div className="confirm-card reinspection-closing-card zoom-in-soft">
                <div className="reinspection-closing-head">
                    <div className="reinspection-closing-title-wrap">
                        <span className="reinspection-closing-icon" aria-hidden="true">
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.1"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                <polyline points="22 4 12 14.01 9 11.01" />
                            </svg>
                        </span>
                        <div>
                            <h3 id="reinspection-closing-title">Observação de fechamento</h3>
                            <div className="reinspection-closing-badges">
                                <span className="reinspection-closing-badge">UH {uh}</span>
                                <span className="reinspection-closing-badge module">{moduleLabel}</span>
                            </div>
                        </div>
                    </div>
                </div>

                <p className="reinspection-closing-subtitle">
                    {subtitle ??
                        'Registre a observação de fechamento desta reinspeção (o que foi corrigido, conferido ou validado).'}
                </p>

                {items.length > 0 || (originalNote && originalNote.trim()) ? (
                    <div className="reinspection-closing-context">
                        {items.length > 0 ? (
                            <ul className="reinspection-closing-items">
                                {items.map((item) => (
                                    <li key={item.id}>
                                        <strong>{item.label}</strong>
                                        {item.meta ? <span>{item.meta}</span> : null}
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                        {originalNote && originalNote.trim() ? (
                            <p className="reinspection-closing-origin-note">
                                <b>Obs. original:</b> {originalNote}
                            </p>
                        ) : null}
                    </div>
                ) : null}

                <form onSubmit={handleSubmit} className="reinspection-closing-form">
                    <label htmlFor="reinspection-closing-textarea">
                        Observação de fechamento da reinspeção
                        <textarea
                            ref={textareaRef}
                            id="reinspection-closing-textarea"
                            value={value}
                            onChange={(event) => onChange(event.target.value)}
                            placeholder={
                                moduleLabel === 'Qualidade'
                                    ? 'Ex.: Pendência corrigida pelo setor responsável e validada na reinspeção...'
                                    : 'Ex.: Quarto refeito pela camareira e conferido dentro do padrão...'
                            }
                            rows={4}
                            disabled={isSaving}
                        />
                    </label>
                    <span className="reinspection-closing-hint">
                        Ficará registrada no histórico da reinspeção e nas exportações (CSV / Excel).
                    </span>

                    <div className="reinspection-closing-actions">
                        <button
                            type="button"
                            className="ghost-btn"
                            onClick={onCancel}
                            disabled={isSaving}
                        >
                            {cancelLabel}
                        </button>
                        <button
                            type="submit"
                            className={isSaving ? 'save-btn is-saving' : 'save-btn'}
                            disabled={isSaving}
                        >
                            {isSaving ? 'Salvando...' : confirmLabel}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
