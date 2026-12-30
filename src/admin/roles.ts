export type UserRole = 'qualidade' | 'governanca'

export interface UserAccountRecord {
    uid: string
    email: string
    displayName: string
    role: UserRole
    active: boolean
    createdAt?: string
    updatedAt?: string
    createdByEmail?: string
    updatedByEmail?: string
}

export interface UserPermissions {
    role: UserRole
    roleLabel: string
    // Governança module
    canViewGovernance: boolean
    canCreateGovernance: boolean
    canEditGovernance: boolean
    canDeleteGovernance: boolean
    canCompleteGovernanceRework: boolean
    // Qualidade module
    canViewQuality: boolean
    canCreateQuality: boolean
    canEditQuality: boolean
    canDeleteQuality: boolean
    canManageQualityCalendar: boolean
    canMarkQualityReinspectionDone: boolean
    canReopenQualityReinspection: boolean
    // Admin panel
    canAccessAdmin: boolean
}

export interface RoleMetadata {
    id: UserRole
    label: string
    shortLabel: string
    hierarchyLevel: string
    summary: string
    highlights: string[]
}

export const ROLE_METADATA: Record<UserRole, RoleMetadata> = {
    qualidade: {
        id: 'qualidade',
        label: 'Qualidade',
        shortLabel: 'Qualidade',
        hierarchyLevel: 'Nível 1 · Acesso Total',
        summary: 'Controle completo em todos os módulos, calendário, auditorias e gestão de contas.',
        highlights: [
            'Governança: criar, editar, excluir e finalizar retrabalhos',
            'Qualidade: registrar checklists, editar, excluir auditorias e programar calendário',
            'Reinspeções: marcar como feitas e reabrir pendências',
            'Administração: criar contas, definir hierarquia e ativar/desativar acessos',
        ],
    },
    governanca: {
        id: 'governanca',
        label: 'Governança',
        shortLabel: 'Governança',
        hierarchyLevel: 'Nível 2 · Operacional',
        summary: 'Acesso total na Governança; na Qualidade apenas consulta e conclusão de reinspeções.',
        highlights: [
            'Governança: criar, editar, excluir e finalizar retrabalhos',
            'Qualidade: visualizar painel, auditorias, NCs e calendário (somente leitura)',
            'Qualidade (Reinspeções): marcar reinspeções pendentes como feitas (OK)',
            'Qualidade (Bloqueado): sem permissão para criar, editar ou excluir auditorias',
        ],
    },
}

export interface PermissionMatrixRow {
    area: string
    action: string
    qualidade: string
    governanca: string
    governancaAllowed: 'full' | 'partial' | 'denied'
}

export const PERMISSION_MATRIX: PermissionMatrixRow[] = [
    {
        area: 'Governança',
        action: 'Registrar, editar, excluir e concluir retrabalhos',
        qualidade: 'Permitido',
        governanca: 'Permitido',
        governancaAllowed: 'full',
    },
    {
        area: 'Qualidade',
        action: 'Visualizar painel, relatórios, checklists e NCs',
        qualidade: 'Permitido',
        governanca: 'Permitido',
        governancaAllowed: 'full',
    },
    {
        area: 'Qualidade',
        action: 'Marcar reinspeção como feita (OK)',
        qualidade: 'Permitido',
        governanca: 'Permitido',
        governancaAllowed: 'full',
    },
    {
        area: 'Qualidade',
        action: 'Registrar novo checklist ou editar/excluir auditorias',
        qualidade: 'Permitido',
        governanca: 'Bloqueado',
        governancaAllowed: 'denied',
    },
    {
        area: 'Qualidade',
        action: 'Calendário de vistorias (programar/repassar UHs)',
        qualidade: 'Permitido',
        governanca: 'Somente leitura',
        governancaAllowed: 'partial',
    },
    {
        area: 'Painel Admin',
        action: 'Criar contas, definir hierarquia e gerenciar acessos',
        qualidade: 'Permitido',
        governanca: 'Bloqueado',
        governancaAllowed: 'denied',
    },
]

export const isUserRole = (value: unknown): value is UserRole =>
    value === 'qualidade' || value === 'governanca'

export const getRoleLabel = (role: UserRole): string => ROLE_METADATA[role].label

export function getPermissionsForRole(role: UserRole): UserPermissions {
    if (role === 'qualidade') {
        return {
            role: 'qualidade',
            roleLabel: ROLE_METADATA.qualidade.label,
            canViewGovernance: true,
            canCreateGovernance: true,
            canEditGovernance: true,
            canDeleteGovernance: true,
            canCompleteGovernanceRework: true,
            canViewQuality: true,
            canCreateQuality: true,
            canEditQuality: true,
            canDeleteQuality: true,
            canManageQualityCalendar: true,
            canMarkQualityReinspectionDone: true,
            canReopenQualityReinspection: true,
            canAccessAdmin: true,
        }
    }

    return {
        role: 'governanca',
        roleLabel: ROLE_METADATA.governanca.label,
        canViewGovernance: true,
        canCreateGovernance: true,
        canEditGovernance: true,
        canDeleteGovernance: true,
        canCompleteGovernanceRework: true,
        canViewQuality: true,
        canCreateQuality: false,
        canEditQuality: false,
        canDeleteQuality: false,
        canManageQualityCalendar: false,
        canMarkQualityReinspectionDone: true,
        canReopenQualityReinspection: false,
        canAccessAdmin: false,
    }
}
