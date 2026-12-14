export type GovernanceAnswer = 'C' | 'NC' | 'NA'

export interface GovernanceChecklistItem {
    id: string
    categoryId: string
    label: string
    onlyFirstFloor?: boolean
}

export interface GovernanceChecklistCategory {
    id: string
    number: number
    title: string
    shortTitle: string
    items: GovernanceChecklistItem[]
}

export const GOVERNANCE_CHECKLIST_CATEGORIES: GovernanceChecklistCategory[] = [
    {
        id: 'entrada-ambiente',
        number: 1,
        title: '1. Entrada e Ambiente Geral',
        shortTitle: 'Entrada e Ambiente',
        items: [
            {
                id: 'gov-entrada-aroma',
                categoryId: 'entrada-ambiente',
                label: 'Porta de entrada e maçaneta, teto e lâmpada da entrada e aroma do ambiente?',
            },
            {
                id: 'gov-iluminacao-ar',
                categoryId: 'entrada-ambiente',
                label: 'Iluminação (teto, mesa e cabeceira) e ar-condicionado com termostato em 22°?',
            },
            {
                id: 'gov-cortinas-decor',
                categoryId: 'entrada-ambiente',
                label: 'Cortinas (verificar rodízios), espelhos e quadros verificados e limpos?',
            },
        ],
    },
    {
        id: 'quarto-mobiliario',
        number: 2,
        title: '2. Quarto, Cama e Mobiliário',
        shortTitle: 'Quarto e Cama',
        items: [
            {
                id: 'gov-cama-enxoval',
                categoryId: 'quarto-mobiliario',
                label: 'Arrumação da cama, travesseiros, fronhas, lençóis e mantas no padrão?',
            },
            {
                id: 'gov-moveis-bancada',
                categoryId: 'quarto-mobiliario',
                label: 'Mesinha de cabeceira (limpeza e organização), mesa, cadeiras e bancada limpos?',
            },
            {
                id: 'gov-maleiro-cabides',
                categoryId: 'quarto-mobiliario',
                label: 'Maleiro, cabideiro e cabides limpos e organizados?',
            },
        ],
    },
    {
        id: 'equipamentos-frigobar',
        number: 3,
        title: '3. Equipamentos e Frigobar',
        shortTitle: 'Equipamentos e Frigobar',
        items: [
            {
                id: 'gov-tv-controles',
                categoryId: 'equipamentos-frigobar',
                label: 'Televisão e controles remotos verificados e funcionando?',
            },
            {
                id: 'gov-cofre-telefone',
                categoryId: 'equipamentos-frigobar',
                label: 'Cofre e telefone testados e funcionando?',
            },
            {
                id: 'gov-frigobar-itens',
                categoryId: 'equipamentos-frigobar',
                label: 'Frigobar (limpeza e organização), copos (2) e cesta de guloseimas conferidos?',
            },
        ],
    },
    {
        id: 'primeiro-andar',
        number: 4,
        title: '4. Varanda e Banheira (Aptos 1° Andar)',
        shortTitle: 'Varanda e Banheira',
        items: [
            {
                id: 'gov-varanda',
                categoryId: 'primeiro-andar',
                label: 'Limpeza da porta da varanda e varanda (limpeza e iluminação) — aptos 1° andar?',
                onlyFirstFloor: true,
            },
            {
                id: 'gov-banheira',
                categoryId: 'primeiro-andar',
                label: 'Limpeza da banheira — aptos 1° andar?',
                onlyFirstFloor: true,
            },
        ],
    },
    {
        id: 'banheiro-finalizacao',
        number: 5,
        title: '5. Banheiro e Finalização',
        shortTitle: 'Banheiro e Finalização',
        items: [
            {
                id: 'gov-banheiro-estrutura',
                categoryId: 'banheiro-finalizacao',
                label: 'Limpeza da porta do banheiro, teto, lâmpadas e secador de cabelo funcionando?',
            },
            {
                id: 'gov-banheiro-hidraulica',
                categoryId: 'banheiro-finalizacao',
                label: 'Descarga, ducha higiênica e ralos verificados e funcionando?',
            },
            {
                id: 'gov-banheiro-higienizacao',
                categoryId: 'banheiro-finalizacao',
                label: 'Limpeza e higienização de piso, paredes, vaso sanitário, pia, torneira, chuveiro, espelho, toalheiros e lixeira?',
            },
            {
                id: 'gov-banheiro-enxoval',
                categoryId: 'banheiro-finalizacao',
                label: 'Toalhas de banho, rosto e piso, reposição de papel higiênico e amenities completos?',
            },
            {
                id: 'gov-finalizacao',
                categoryId: 'banheiro-finalizacao',
                label: 'Porta do banheiro entreaberta, luzes apagadas e aromatizante aplicado?',
            },
        ],
    },
]

export const ALL_GOVERNANCE_ITEMS: GovernanceChecklistItem[] =
    GOVERNANCE_CHECKLIST_CATEGORIES.flatMap((category) => category.items)

export const GOVERNANCE_ITEMS_BY_ID: Record<string, GovernanceChecklistItem> = Object.fromEntries(
    ALL_GOVERNANCE_ITEMS.map((item) => [item.id, item]),
)

export const isGovernanceAnswer = (value: unknown): value is GovernanceAnswer =>
    value === 'C' || value === 'NC' || value === 'NA'

export const isFirstFloorUh = (uh: string): boolean => {
    const cleaned = uh.trim().replace(/^uh\s*/i, '').trim()
    return /^1\d{2}$/.test(cleaned)
}

export const buildEmptyGovernanceAnswers = (): Record<string, GovernanceAnswer | undefined> => {
    const map: Record<string, GovernanceAnswer | undefined> = {}
    ALL_GOVERNANCE_ITEMS.forEach((item) => {
        map[item.id] = undefined
    })
    return map
}

export const buildAllConformeGovernanceAnswers = (uh?: string): Record<string, GovernanceAnswer> => {
    const firstFloor = uh ? isFirstFloorUh(uh) : true
    const map: Record<string, GovernanceAnswer> = {}
    ALL_GOVERNANCE_ITEMS.forEach((item) => {
        map[item.id] = item.onlyFirstFloor && !firstFloor ? 'NA' : 'C'
    })
    return map
}

export const hasGovernanceChecklist = (
    answers?: Record<string, GovernanceAnswer>,
): answers is Record<string, GovernanceAnswer> =>
    Boolean(answers && Object.keys(answers).length > 0)

export const evaluateGovernanceAnswers = (
    answers: Record<string, GovernanceAnswer | undefined>,
) => {
    let conformeCount = 0
    let nonConformeCount = 0
    let naCount = 0
    let answeredCount = 0

    ALL_GOVERNANCE_ITEMS.forEach((item) => {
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
    const status: 'Conforme' | 'Retrabalho' = nonConformeCount > 0 ? 'Retrabalho' : 'Conforme'

    return {
        totalItems: ALL_GOVERNANCE_ITEMS.length,
        answeredCount,
        conformeCount,
        nonConformeCount,
        naCount,
        applicableCount,
        conformityPercent,
        status,
    }
}
