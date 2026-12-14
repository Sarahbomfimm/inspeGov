export type QualityAnswer = 'C' | 'NC' | 'NA'

export type QualityReinspectionStatus = 'Pendente' | 'OK'

export type QualityOverallStatus = 'Conforme' | 'Não Conforme'

export type QualitySector =
    | 'Governança'
    | 'Manutenção'
    | 'Lavanderia'
    | 'A&B / Frigobar'
    | 'TI / Eletrônica'
    | 'Recepção'
    | 'Compras / Suprimentos'
    | 'Outro'

export const QUALITY_SECTORS: QualitySector[] = [
    'Governança',
    'Manutenção',
    'Lavanderia',
    'A&B / Frigobar',
    'TI / Eletrônica',
    'Recepção',
    'Compras / Suprimentos',
    'Outro',
]

export interface QualityChecklistItem {
    id: string
    categoryId: string
    label: string
    defaultSector: QualitySector
}

export interface QualityChecklistCategory {
    id: string
    number: number
    title: string
    shortTitle: string
    items: QualityChecklistItem[]
}

export interface QualityNonConformity {
    id: string
    itemId?: string
    problem: string
    sector: QualitySector
    reinspectionStatus: QualityReinspectionStatus
    reinspectedAt?: string
    reinspectedByEmail?: string
    reinspectionClosingNote?: string
}

export interface QualityInspectionRecord {
    id: number
    firestoreId?: string
    ownerId?: string
    recordType: 'quality'
    createdAt?: string
    updatedAt?: string
    createdByEmail?: string
    updatedByEmail?: string
    hotel: string
    uh: string
    inspector: string
    housekeeper?: string
    date: string
    month: string
    time: string
    answers: Record<string, QualityAnswer>
    nonConformities: QualityNonConformity[]
    status: QualityOverallStatus
    conformityPercent: number
    note: string
    legacyPaperAudit?: boolean
}

export interface QualityScheduleRecord {
    id: number
    firestoreId?: string
    ownerId?: string
    recordType: 'quality-schedule'
    hotel: string
    date: string
    month: string
    uhs: string[]
    createdAt?: string
    updatedAt?: string
    createdByEmail?: string
    updatedByEmail?: string
}

export const QUALITY_CHECKLIST_CATEGORIES: QualityChecklistCategory[] = [
    {
        id: 'entrada-ambiente',
        number: 1,
        title: '1. Entrada e Ambiente',
        shortTitle: 'Entrada e Ambiente',
        items: [
            {
                id: 'ea-porta-fechadura',
                categoryId: 'entrada-ambiente',
                label: 'Porta, fechadura eletrônica funcionando perfeitamente?',
                defaultSector: 'Manutenção',
            },
            {
                id: 'ea-odores',
                categoryId: 'entrada-ambiente',
                label: 'Ambiente livre de odores (mofo, cigarro, esgoto ou produtos fortes)?',
                defaultSector: 'Governança',
            },
            {
                id: 'ea-iluminacao-tv-ar',
                categoryId: 'entrada-ambiente',
                label: 'Iluminação Completa / TV e climatização (Ar-condicionado) ligada/testada, sem ruídos ou vazamentos?',
                defaultSector: 'Manutenção',
            },
        ],
    },
    {
        id: 'quarto-enxoval',
        number: 2,
        title: '2. Quarto e Enxoval',
        shortTitle: 'Quarto e Enxoval',
        items: [
            {
                id: 'qe-cama-enxoval',
                categoryId: 'quarto-enxoval',
                label: 'Cama montada no padrão (lençóis esticados, sem manchas, furos ou fios puxados) e travesseiros / protetores limpos, sem odores e na quantidade padrão?',
                defaultSector: 'Governança',
            },
            {
                id: 'qe-piso-moveis',
                categoryId: 'quarto-enxoval',
                label: 'Piso, tapetes, cortinas e móveis limpos (sem poeira, cabelos ou marcas)?',
                defaultSector: 'Governança',
            },
            {
                id: 'qe-lixeiras',
                categoryId: 'quarto-enxoval',
                label: 'Lixeiras limpas e com saco plástico trocado?',
                defaultSector: 'Governança',
            },
        ],
    },
    {
        id: 'banheiro',
        number: 3,
        title: '3. Banheiro',
        shortTitle: 'Banheiro',
        items: [
            {
                id: 'bn-higienizacao',
                categoryId: 'banheiro',
                label: 'Sanitário, pia, box, espelhos e ralo higienizados, secos e sem resíduos/cabelos?',
                defaultSector: 'Governança',
            },
            {
                id: 'bn-enxoval-amenities',
                categoryId: 'banheiro',
                label: 'Enxoval de banho completo e dobrado no padrão (banho, rosto, piso) e amenities / papel higiênico repostos conforme padrão do hotel?',
                defaultSector: 'Governança',
            },
            {
                id: 'bn-descarga',
                categoryId: 'banheiro',
                label: 'Descarga funcionando sem vazamentos?',
                defaultSector: 'Manutenção',
            },
        ],
    },
    {
        id: 'equipamentos-itens',
        number: 4,
        title: '4. Equipamentos e Itens',
        shortTitle: 'Equipamentos e Itens',
        items: [
            {
                id: 'eq-frigobar',
                categoryId: 'equipamentos-itens',
                label: 'Frigobar limpo, gelando, sem gelo excessivo e abastecido (se aplicável)?',
                defaultSector: 'A&B / Frigobar',
            },
            {
                id: 'eq-eletronicos-cofre',
                categoryId: 'equipamentos-itens',
                label: 'Telefone, tomadas, cofre e secador de cabelo testados e operantes?',
                defaultSector: 'Manutenção',
            },
            {
                id: 'eq-materiais-informativos',
                categoryId: 'equipamentos-itens',
                label: 'Materiais informativos do hotel (cardápio, aviso de Wi-Fi) íntegros?',
                defaultSector: 'Recepção',
            },
        ],
    },
]

export const ALL_QUALITY_ITEMS: QualityChecklistItem[] = QUALITY_CHECKLIST_CATEGORIES.flatMap(
    (category) => category.items,
)

export const QUALITY_ITEMS_BY_ID: Record<string, QualityChecklistItem> = Object.fromEntries(
    ALL_QUALITY_ITEMS.map((item) => [item.id, item]),
)

export const isQualityAnswer = (value: unknown): value is QualityAnswer =>
    value === 'C' || value === 'NC' || value === 'NA'

export const isQualitySector = (value: unknown): value is QualitySector =>
    typeof value === 'string' && QUALITY_SECTORS.includes(value as QualitySector)

export const isQualityReinspectionStatus = (value: unknown): value is QualityReinspectionStatus =>
    value === 'Pendente' || value === 'OK'

export const buildEmptyAnswers = (): Record<string, QualityAnswer | undefined> => {
    const map: Record<string, QualityAnswer | undefined> = {}
    ALL_QUALITY_ITEMS.forEach((item) => {
        map[item.id] = undefined
    })
    return map
}

export const buildAllConformeAnswers = (): Record<string, QualityAnswer> => {
    const map: Record<string, QualityAnswer> = {}
    ALL_QUALITY_ITEMS.forEach((item) => {
        map[item.id] = 'C'
    })
    return map
}

export const evaluateQualityAnswers = (
    answers: Record<string, QualityAnswer | undefined>,
    nonConformities: QualityNonConformity[],
) => {
    let conformeCount = 0
    let nonConformeCount = 0
    let naCount = 0
    let answeredCount = 0

    ALL_QUALITY_ITEMS.forEach((item) => {
        const answer = answers[item.id]
        if (answer === 'C') {
            conformeCount += 1
            answeredCount += 1
        } else if (answer === 'NC') {
            nonConformeCount += 1
            answeredCount += 1
        } else if (answer === 'NA') {
            naCount += 1
            answeredCount += 1
        }
    })

    const applicableCount = conformeCount + nonConformeCount
    const conformityPercent =
        applicableCount > 0 ? Math.round((conformeCount / applicableCount) * 100) : 100

    const hasNonConformity = nonConformeCount > 0 || nonConformities.length > 0
    const status: QualityOverallStatus = hasNonConformity ? 'Não Conforme' : 'Conforme'

    return {
        totalItems: ALL_QUALITY_ITEMS.length,
        answeredCount,
        conformeCount,
        nonConformeCount,
        naCount,
        applicableCount,
        conformityPercent,
        status,
    }
}

export const getPendingReinspectionsCount = (record: QualityInspectionRecord) =>
    record.nonConformities.filter((nc) => nc.reinspectionStatus === 'Pendente').length

export const isQualityReinspectionPending = (record: QualityInspectionRecord) => {
    if (record.nonConformities.length > 0) {
        return getPendingReinspectionsCount(record) > 0
    }
    return record.status === 'Não Conforme'
}

export const isQualityReinspectionCompleted = (record: QualityInspectionRecord) =>
    record.status === 'Não Conforme' &&
    record.nonConformities.length > 0 &&
    getPendingReinspectionsCount(record) === 0
