import { useMemo, useState, type FormEvent } from 'react'
import {
    ROLE_METADATA,
    type UserAccountRecord,
    type UserRole,
} from './roles'

type NoticeType = 'sucesso' | 'aviso' | 'info'
type RoleFilter = 'todos' | UserRole | 'inativos'

interface AdminPanelProps {
    accounts: UserAccountRecord[]
    currentUserUid: string
    isLoading: boolean
    isCreating: boolean
    updatingUid: string | null
    hasFirestoreRulesWarning: boolean
    onCreateAccount: (payload: {
        displayName: string
        email: string
        password: string
        role: UserRole
    }) => Promise<boolean>
    onUpdateAccount: (
        uid: string,
        updates: {
            displayName?: string
            role?: UserRole
            active?: boolean
        },
    ) => Promise<boolean>
    onSendPasswordReset: (email: string) => Promise<void>
    onNotify: (message: string, type?: NoticeType) => void
    formatDateTimeBR: (value?: string) => string
}

const getInitials = (name: string, email: string) => {
    const source = name.trim() || email.split('@')[0] || 'US'
    const parts = source.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    }
    return source.replace(/[^a-zA-ZÀ-ÿ]/g, '').slice(0, 2).toUpperCase() || 'US'
}

export function AdminPanel({
    accounts,
    currentUserUid,
    isLoading,
    isCreating,
    updatingUid,
    hasFirestoreRulesWarning,
    onCreateAccount,
    onUpdateAccount,
    onSendPasswordReset,
    onNotify,
    formatDateTimeBR,
}: AdminPanelProps) {
    // ── Create account form state ──
    const [displayName, setDisplayName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [role, setRole] = useState<UserRole>('governanca')

    // ── Account list filters ──
    const [roleFilter, setRoleFilter] = useState<RoleFilter>('todos')
    const [searchQuery, setSearchQuery] = useState('')
    const [resettingEmail, setResettingEmail] = useState<string | null>(null)

    // ── Edit account modal state ──
    const [editingAccount, setEditingAccount] = useState<UserAccountRecord | null>(null)
    const [editName, setEditName] = useState('')
    const [editRole, setEditRole] = useState<UserRole>('governanca')
    const [editActive, setEditActive] = useState(true)

    const stats = useMemo(() => {
        const total = accounts.length
        const activeCount = accounts.filter((acc) => acc.active).length
        const inactiveCount = total - activeCount
        const qualidadeCount = accounts.filter((acc) => acc.role === 'qualidade' && acc.active).length
        const governancaCount = accounts.filter((acc) => acc.role === 'governanca' && acc.active).length
        return {
            total,
            activeCount,
            inactiveCount,
            qualidadeCount,
            governancaCount,
        }
    }, [accounts])

    const activeQualityAdminsCount = useMemo(
        () => accounts.filter((acc) => acc.role === 'qualidade' && acc.active).length,
        [accounts],
    )

    const filteredAccounts = useMemo(() => {
        const term = searchQuery.trim().toLowerCase()
        return accounts
            .filter((acc) => {
                if (roleFilter === 'inativos') {
                    if (acc.active) return false
                } else if (roleFilter === 'qualidade' || roleFilter === 'governanca') {
                    if (acc.role !== roleFilter) return false
                }

                if (term) {
                    const nameMatch = acc.displayName.toLowerCase().includes(term)
                    const emailMatch = acc.email.toLowerCase().includes(term)
                    const roleMatch = ROLE_METADATA[acc.role].label.toLowerCase().includes(term)
                    if (!nameMatch && !emailMatch && !roleMatch) return false
                }

                return true
            })
            .sort((a, b) => {
                if (a.active !== b.active) return a.active ? -1 : 1
                if (a.role !== b.role) return a.role === 'qualidade' ? -1 : 1
                return a.displayName.localeCompare(b.displayName, 'pt-BR')
            })
    }, [accounts, roleFilter, searchQuery])

    const isLastActiveAdmin = (account: UserAccountRecord) =>
        account.role === 'qualidade' && account.active && activeQualityAdminsCount <= 1

    const handleSubmitCreate = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        const trimmedName = displayName.trim()
        const normalizedEmail = email.trim().toLowerCase()

        if (!trimmedName) {
            onNotify('Informe o nome completo do usuário.', 'aviso')
            return
        }

        if (!normalizedEmail || !normalizedEmail.includes('@')) {
            onNotify('Informe um e-mail corporativo válido.', 'aviso')
            return
        }

        if (password.length < 6) {
            onNotify('A senha inicial deve ter pelo menos 6 caracteres.', 'aviso')
            return
        }

        if (password !== confirmPassword) {
            onNotify('A confirmação de senha não confere.', 'aviso')
            return
        }

        const created = await onCreateAccount({
            displayName: trimmedName,
            email: normalizedEmail,
            password,
            role,
        })

        if (created) {
            setDisplayName('')
            setEmail('')
            setPassword('')
            setConfirmPassword('')
            setShowPassword(false)
            setRole('governanca')
        }
    }

    const handleQuickRoleChange = async (account: UserAccountRecord, nextRole: UserRole) => {
        if (nextRole === account.role) return

        if (nextRole !== 'qualidade' && isLastActiveAdmin(account)) {
            onNotify(
                'Não é possível rebaixar a única conta ativa com hierarquia Qualidade.',
                'aviso',
            )
            return
        }

        await onUpdateAccount(account.uid, { role: nextRole })
    }

    const handleToggleActive = async (account: UserAccountRecord) => {
        if (account.uid === currentUserUid) {
            onNotify('Você não pode desativar a própria conta em uso.', 'aviso')
            return
        }

        if (account.active && isLastActiveAdmin(account)) {
            onNotify('Mantenha pelo menos uma conta Qualidade ativa no sistema.', 'aviso')
            return
        }

        await onUpdateAccount(account.uid, { active: !account.active })
    }

    const openEditModal = (account: UserAccountRecord) => {
        setEditingAccount(account)
        setEditName(account.displayName)
        setEditRole(account.role)
        setEditActive(account.active)
    }

    const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!editingAccount) return

        const trimmedName = editName.trim()
        if (!trimmedName) {
            onNotify('Informe o nome do usuário.', 'aviso')
            return
        }

        if (editingAccount.uid === currentUserUid && !editActive) {
            onNotify('Você não pode desativar a própria conta em uso.', 'aviso')
            return
        }

        const wouldRemoveLastAdmin =
            isLastActiveAdmin(editingAccount) && (editRole !== 'qualidade' || !editActive)
        if (wouldRemoveLastAdmin) {
            onNotify(
                'É obrigatório manter ao menos uma conta ativa com hierarquia Qualidade.',
                'aviso',
            )
            return
        }

        const saved = await onUpdateAccount(editingAccount.uid, {
            displayName: trimmedName,
            role: editRole,
            active: editActive,
        })

        if (saved) {
            setEditingAccount(null)
        }
    }

    const handleResetPasswordClick = async (targetEmail: string) => {
        setResettingEmail(targetEmail)
        try {
            await onSendPasswordReset(targetEmail)
        } finally {
            setResettingEmail(null)
        }
    }

    return (
        <div className="admin-module">
            {hasFirestoreRulesWarning ? (
                <div className="admin-rules-banner" role="alert">
                    <span className="admin-rules-banner-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="8" x2="12" y2="12" />
                            <line x1="12" y1="16" x2="12.01" y2="16" />
                        </svg>
                    </span>
                    <div>
                        <strong>Atualize as regras do Firestore para compartilhamento entre contas</strong>
                        <p>
                            O Firebase bloqueou a leitura compartilhada da coleção <code>inspections</code> ou{' '}
                            <code>users</code>. Aplique o arquivo <code>firestore.rules</code> no Console do Firebase
                            (Firestore Database → Regras) para que contas de Governança e Qualidade visualizem os mesmos
                            registros com as permissões corretas.
                        </p>
                    </div>
                </div>
            ) : null}

            {/* ── KPI Row ── */}
            <section className="stats-row" aria-label="Resumo de contas cadastradas">
                <button
                    type="button"
                    className={`stat-card interactive ${roleFilter === 'todos' ? 'active' : ''}`}
                    onClick={() => setRoleFilter('todos')}
                >
                    <span className="stat-label">Contas cadastradas</span>
                    <strong className="stat-value">{stats.total}</strong>
                    <span className="stat-foot">{stats.activeCount} ativa(s) no sistema</span>
                </button>

                <button
                    type="button"
                    className={`stat-card interactive ${roleFilter === 'qualidade' ? 'active' : ''}`}
                    onClick={() => setRoleFilter('qualidade')}
                >
                    <span className="stat-label">Perfil Qualidade</span>
                    <strong className="stat-value">{stats.qualidadeCount}</strong>
                    <span className="stat-foot">Acesso total + Painel Admin</span>
                </button>

                <button
                    type="button"
                    className={`stat-card interactive ${roleFilter === 'governanca' ? 'active' : ''}`}
                    onClick={() => setRoleFilter('governanca')}
                >
                    <span className="stat-label">Perfil Governança</span>
                    <strong className="stat-value">{stats.governancaCount}</strong>
                    <span className="stat-foot">Total Gov. · Reinspeção Qualidade</span>
                </button>

                <button
                    type="button"
                    className={`stat-card warning interactive ${roleFilter === 'inativos' ? 'active' : ''}`}
                    onClick={() => setRoleFilter('inativos')}
                >
                    <span className="stat-label">Contas desativadas</span>
                    <strong className="stat-value">{stats.inactiveCount}</strong>
                    <span className="stat-foot">Acesso bloqueado</span>
                </button>
            </section>

            {/* ── Create Account Panel ── */}
            <section className="panel admin-create-panel">
                <div className="panel-header">
                    <span className="icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                            <circle cx="8.5" cy="7" r="4" />
                            <line x1="20" y1="8" x2="20" y2="14" />
                            <line x1="23" y1="11" x2="17" y2="11" />
                        </svg>
                    </span>
                    <div>
                        <h2>Criar nova conta</h2>
                        <p className="admin-panel-sub">
                            A conta é criada no Firebase Auth sem encerrar sua sessão atual.
                        </p>
                    </div>
                </div>

                <form className="inspection-form admin-create-form" onSubmit={handleSubmitCreate}>
                    <div className="admin-form-grid">
                        <label>
                            Nome completo
                            <input
                                type="text"
                                value={displayName}
                                onChange={(event) => setDisplayName(event.target.value)}
                                placeholder="Ex.: Maria Oliveira"
                                autoComplete="off"
                                required
                            />
                        </label>

                        <label>
                            E-mail corporativo
                            <input
                                type="email"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="ex.: maria@inspegov.com"
                                autoComplete="off"
                                required
                            />
                        </label>

                        <label>
                            Senha inicial
                            <div className="admin-password-wrap">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    placeholder="Mínimo de 6 caracteres"
                                    autoComplete="new-password"
                                    minLength={6}
                                    required
                                />
                                <button
                                    type="button"
                                    className="admin-password-toggle"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                                >
                                    {showPassword ? 'Ocultar' : 'Mostrar'}
                                </button>
                            </div>
                        </label>

                        <label>
                            Confirmar senha
                            <input
                                type={showPassword ? 'text' : 'password'}
                                value={confirmPassword}
                                onChange={(event) => setConfirmPassword(event.target.value)}
                                placeholder="Repita a senha inicial"
                                autoComplete="new-password"
                                minLength={6}
                                required
                            />
                        </label>
                    </div>

                    <div className="admin-role-picker-block">
                        <span className="admin-role-picker-label">Hierarquia / Cargo</span>
                        <div className="admin-role-cards" role="radiogroup" aria-label="Selecionar hierarquia da conta">
                            {(['governanca', 'qualidade'] as UserRole[]).map((roleOption) => {
                                const meta = ROLE_METADATA[roleOption]
                                const isSelected = role === roleOption
                                return (
                                    <button
                                        key={roleOption}
                                        type="button"
                                        role="radio"
                                        aria-checked={isSelected}
                                        className={`admin-role-option ${roleOption} ${isSelected ? 'selected' : ''}`}
                                        onClick={() => setRole(roleOption)}
                                    >
                                        <div className="admin-role-option-head">
                                            <span className={`role-badge role-${roleOption}`}>
                                                {meta.label}
                                            </span>
                                            <span className="admin-role-level">{meta.hierarchyLevel}</span>
                                        </div>
                                        <p className="admin-role-option-summary">{meta.summary}</p>
                                        <ul className="admin-role-option-list">
                                            {meta.highlights.map((item) => (
                                                <li key={item}>{item}</li>
                                            ))}
                                        </ul>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    <button
                        type="submit"
                        className={isCreating ? 'save-btn is-saving' : 'save-btn'}
                        disabled={isCreating}
                    >
                        {isCreating ? 'Criando conta...' : 'Criar conta e atribuir hierarquia'}
                    </button>
                </form>
            </section>

            {/* ── Registered Accounts List ── */}
            <section className="panel admin-accounts-panel">
                <div className="panel-header">
                    <span className="icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                            <circle cx="9" cy="7" r="4" />
                            <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                        </svg>
                    </span>
                    <h2>Contas cadastradas</h2>
                    <span className="badge-count">{filteredAccounts.length} conta(s)</span>
                </div>

                <div className="admin-accounts-toolbar">
                    <div className="admin-filter-pills" role="tablist" aria-label="Filtrar contas por perfil">
                        {(
                            [
                                { id: 'todos', label: `Todas (${stats.total})` },
                                { id: 'qualidade', label: `Qualidade (${stats.qualidadeCount})` },
                                { id: 'governanca', label: `Governança (${stats.governancaCount})` },
                                { id: 'inativos', label: `Desativadas (${stats.inactiveCount})` },
                            ] as Array<{ id: RoleFilter; label: string }>
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={roleFilter === tab.id}
                                className={`preset-btn ${roleFilter === tab.id ? 'active' : ''}`}
                                onClick={() => setRoleFilter(tab.id)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <div className="quality-search-input-wrap admin-search-wrap">
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="quality-search-icon"
                            aria-hidden="true"
                        >
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(event) => setSearchQuery(event.target.value)}
                            placeholder="Buscar por nome ou e-mail..."
                            aria-label="Buscar conta"
                        />
                    </div>
                </div>

                {isLoading ? (
                    <p className="empty-state">Carregando contas cadastradas...</p>
                ) : filteredAccounts.length === 0 ? (
                    <div className="empty-state">
                        <p>Nenhuma conta encontrada com o filtro atual.</p>
                    </div>
                ) : (
                    <>
                        <div className="admin-accounts-head" aria-hidden="true">
                            <span>Usuário</span>
                            <span>Hierarquia</span>
                            <span>Ações</span>
                        </div>
                        <div className="admin-accounts-list" role="list" aria-label="Lista de usuários">
                            {filteredAccounts.map((account) => {
                                const isSelf = account.uid === currentUserUid
                                const isBusy = updatingUid === account.uid
                                const isResetting = resettingEmail === account.email
                                const lockedAsLastAdmin = isLastActiveAdmin(account)

                                return (
                                    <article
                                        key={account.uid}
                                        className={`admin-user-card ${!account.active ? 'is-inactive' : ''}`}
                                        role="listitem"
                                    >
                                        <div className="admin-user-main">
                                            <div className={`admin-user-avatar role-${account.role}`}>
                                                {getInitials(account.displayName, account.email)}
                                            </div>
                                            <div className="admin-user-info">
                                                <div className="admin-user-name-row">
                                                    <strong>{account.displayName || 'Sem nome'}</strong>
                                                    {isSelf ? (
                                                        <span className="admin-self-tag">Você</span>
                                                    ) : null}
                                                    <span className={`role-badge role-${account.role}`}>
                                                        {ROLE_METADATA[account.role].label}
                                                    </span>
                                                    <span
                                                        className={`admin-status-badge ${
                                                            account.active ? 'active' : 'inactive'
                                                        }`}
                                                    >
                                                        {account.active ? 'Ativa' : 'Desativada'}
                                                    </span>
                                                </div>
                                                <p className="admin-user-email">{account.email}</p>
                                                <small className="admin-user-meta">
                                                    {account.createdAt
                                                        ? `Criada em ${formatDateTimeBR(account.createdAt)}`
                                                        : 'Conta integrada'}
                                                    {account.createdByEmail
                                                        ? ` · por ${account.createdByEmail}`
                                                        : ''}
                                                </small>
                                            </div>
                                        </div>

                                        <div className="admin-user-controls">
                                            <label className="admin-inline-role-field">
                                                <span className="admin-inline-role-label">Hierarquia</span>
                                                <select
                                                    value={account.role}
                                                    disabled={isBusy || lockedAsLastAdmin}
                                                    title={
                                                        lockedAsLastAdmin
                                                            ? 'Única conta Qualidade ativa no sistema'
                                                            : 'Alterar hierarquia da conta'
                                                    }
                                                    onChange={(event) =>
                                                        handleQuickRoleChange(
                                                            account,
                                                            event.target.value as UserRole,
                                                        )
                                                    }
                                                >
                                                    <option value="qualidade">Qualidade (Total)</option>
                                                    <option value="governanca">Governança</option>
                                                </select>
                                            </label>

                                            <div className="admin-user-actions">
                                                <button
                                                    type="button"
                                                    className="card-btn"
                                                    onClick={() => openEditModal(account)}
                                                    disabled={isBusy}
                                                >
                                                    Editar
                                                </button>
                                                <button
                                                    type="button"
                                                    className="card-btn"
                                                    onClick={() => handleResetPasswordClick(account.email)}
                                                    disabled={isBusy || isResetting}
                                                    title="Enviar e-mail de redefinição de senha"
                                                >
                                                    {isResetting ? 'Enviando...' : 'Redefinir senha'}
                                                </button>
                                                {!isSelf ? (
                                                    <button
                                                        type="button"
                                                        className={`card-btn ${account.active ? 'danger' : 'highlight'}`}
                                                        onClick={() => handleToggleActive(account)}
                                                        disabled={isBusy || (account.active && lockedAsLastAdmin)}
                                                    >
                                                        {account.active ? 'Desativar' : 'Reativar'}
                                                    </button>
                                                ) : (
                                                    <span className="admin-action-spacer" aria-hidden="true" />
                                                )}
                                            </div>
                                        </div>
                                    </article>
                                )
                            })}
                        </div>
                    </>
                )}
            </section>

            {/* ── Edit Account Modal ── */}
            {editingAccount ? (
                <div
                    className="modal-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Editar conta de usuário"
                >
                    <div className="modal-card zoom-in">
                        <div className="modal-header">
                            <h3>Editar conta · {editingAccount.email}</h3>
                            <button
                                type="button"
                                className="close-modal"
                                onClick={() => setEditingAccount(null)}
                            >
                                Fechar
                            </button>
                        </div>

                        <form className="inspection-form" onSubmit={handleSaveEdit}>
                            <div className="audit-meta">
                                <p>
                                    <b>E-mail:</b> {editingAccount.email}
                                </p>
                                <p>
                                    <b>Criada em:</b> {formatDateTimeBR(editingAccount.createdAt)}
                                </p>
                                <p>
                                    <b>Última atualização:</b>{' '}
                                    {formatDateTimeBR(editingAccount.updatedAt)}
                                </p>
                            </div>

                            <label>
                                Nome completo
                                <input
                                    type="text"
                                    value={editName}
                                    onChange={(event) => setEditName(event.target.value)}
                                    required
                                />
                            </label>

                            <label>
                                Hierarquia / Perfil
                                <select
                                    value={editRole}
                                    onChange={(event) => setEditRole(event.target.value as UserRole)}
                                    disabled={isLastActiveAdmin(editingAccount)}
                                >
                                    <option value="qualidade">
                                        Qualidade — Acesso total em todos os módulos + Admin
                                    </option>
                                    <option value="governanca">
                                        Governança — Total na Governança · Consulta e Reinspeção na Qualidade
                                    </option>
                                </select>
                            </label>

                            {editingAccount.uid !== currentUserUid ? (
                                <label className="checkbox-field">
                                    <input
                                        type="checkbox"
                                        checked={editActive}
                                        disabled={isLastActiveAdmin(editingAccount)}
                                        onChange={(event) => setEditActive(event.target.checked)}
                                    />
                                    <span>Conta ativa (desmarque para bloquear o acesso imediatamente)</span>
                                </label>
                            ) : null}

                            <button
                                type="submit"
                                className={
                                    updatingUid === editingAccount.uid
                                        ? 'save-btn is-saving'
                                        : 'save-btn'
                                }
                                disabled={updatingUid === editingAccount.uid}
                            >
                                {updatingUid === editingAccount.uid
                                    ? 'Salvando...'
                                    : 'Salvar alterações'}
                            </button>
                        </form>
                    </div>
                </div>
            ) : null}
        </div>
    )
}
