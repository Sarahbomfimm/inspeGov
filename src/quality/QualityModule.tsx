import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
    ALL_QUALITY_ITEMS,
    QUALITY_CHECKLIST_CATEGORIES,
    QUALITY_ITEMS_BY_ID,
    QUALITY_SECTORS,
    buildAllConformeAnswers,
    buildEmptyAnswers,
    evaluateQualityAnswers,
    getPendingReinspectionsCount,
    isQualityReinspectionCompleted,
    isQualityReinspectionPending,
    type QualityAnswer,
    type QualityInspectionRecord,
    type QualityNonConformity,
    type QualityOverallStatus,
    type QualityReinspectionStatus,
    type QualityScheduleRecord,
    type QualitySector,
} from './qualityChecklist'
import { QualityCalendar } from './QualityCalendar'
import {
    ReinspectionClosingModal,
    type ReinspectionClosingModalItem,
} from '../ReinspectionClosingModal'
import type { UserPermissions } from '../admin/roles'

export type QualityView =
    | 'overview'
    | 'report'
    | 'calendar'
    | 'register'
    | 'checklist-detail'
    | 'nc-detail'
type QualityStatusFilter = 'Todos' | QualityOverallStatus
type QualityReinspectionFilter = 'Todos' | 'Pendentes' | 'OK'
type QualityPreset = 'today' | 'week' | 'month' | null
type NoticeType = 'sucesso' | 'aviso' | 'info'

export interface QualityReportFilterPreset {
    startDate?: string
    endDate?: string
    status?: QualityStatusFilter
    reinspection?: QualityReinspectionFilter
    sector?: 'Todos' | QualitySector
    search?: string
    active: boolean
}

interface QualityModuleProps {
    view: QualityView
    permissions: UserPermissions
    selectedHotel: 'praia' | 'express'
    rooms: string[]
    records: QualityInspectionRecord[]
    schedules: QualityScheduleRecord[]
    currentMonthKey: string
    isLoading: boolean
    isSavingNew: boolean
    isSavingEdit: boolean
    isSavingSchedule: boolean
    externalFilterRequest: { token: number; filter: QualityReportFilterPreset } | null
    onNavigate: (view: QualityView) => void
    onSaveSchedule: (date: string, uhs: string[]) => Promise<boolean>
    onTransferSchedule: (fromDate: string, toDate: string, uhs: string[]) => Promise<boolean>
    onCreateRecord: (
        payload: Omit<
            QualityInspectionRecord,
            'id' | 'firestoreId' | 'ownerId' | 'recordType' | 'createdAt' | 'updatedAt' | 'createdByEmail' | 'updatedByEmail'
        >,
    ) => Promise<boolean>
    onUpdateRecord: (
        record: QualityInspectionRecord,
        updates: {
            uh: string
            inspector: string
            date: string
            month: string
            time: string
            answers: Record<string, QualityAnswer>
            nonConformities: QualityNonConformity[]
            status: QualityOverallStatus
            conformityPercent: number
            note: string
        },
    ) => Promise<boolean>
    onToggleNonConformityStatus: (
        record: QualityInspectionRecord,
        nonConformityId: string,
        nextStatus: QualityReinspectionStatus,
        closingNote?: string,
    ) => Promise<void>
    onRequestDelete: (firestoreId?: string) => void
    onNotify: (message: string, type?: NoticeType) => void
    formatDateBR: (date: string) => string
    formatDateTimeBR: (value?: string) => string
    getMonthFromDate: (date: string) => string
    getNowValues: () => { date: string; month: string; time: string }
    downloadBlob: (content: BlobPart, fileName: string, type: string) => void
}

const createNcId = () => `nc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

const normalizeUhValue = (raw: string) => raw.trim().replace(/^uh\s*/i, '').trim()

interface UhComboboxProps {
    id: string
    value: string
    rooms: string[]
    onChange: (value: string) => void
    required?: boolean
}

export function UhCombobox({ id, value, rooms, onChange, required = false }: UhComboboxProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [isFiltering, setIsFiltering] = useState(false)
    const [highlightedIndex, setHighlightedIndex] = useState(-1)
    const containerRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const listRef = useRef<HTMLUListElement>(null)

    const normalizedValue = normalizeUhValue(value)
    const normalizedQuery = normalizedValue.toLowerCase()

    const filteredRooms = useMemo(() => {
        if (!isFiltering || !normalizedQuery) return rooms
        return rooms
            .filter((room) => room.toLowerCase().includes(normalizedQuery))
            .sort((a, b) => {
                const aStarts = a.toLowerCase().startsWith(normalizedQuery) ? 0 : 1
                const bStarts = b.toLowerCase().startsWith(normalizedQuery) ? 0 : 1
                return aStarts - bStarts || a.localeCompare(b, undefined, { numeric: true })
            })
    }, [rooms, isFiltering, normalizedQuery])

    useEffect(() => {
        if (!isOpen) return

        const handleOutsidePointer = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false)
                setIsFiltering(false)
                const cleaned = normalizeUhValue(value)
                if (cleaned !== value) {
                    onChange(cleaned)
                }
            }
        }

        document.addEventListener('mousedown', handleOutsidePointer)
        return () => document.removeEventListener('mousedown', handleOutsidePointer)
    }, [isOpen, value, onChange])

    useEffect(() => {
        if (!isOpen || !listRef.current) return
        const targetIndex =
            highlightedIndex >= 0
                ? highlightedIndex
                : filteredRooms.findIndex((room) => room === normalizedValue)
        if (targetIndex < 0) return

        const optionEl = listRef.current.children[targetIndex] as HTMLElement | undefined
        optionEl?.scrollIntoView({ block: 'nearest' })
    }, [isOpen, highlightedIndex, filteredRooms, normalizedValue])

    const selectRoom = (room: string) => {
        onChange(room)
        setIsOpen(false)
        setIsFiltering(false)
        setHighlightedIndex(-1)
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault()
            if (!isOpen) {
                setIsOpen(true)
                setHighlightedIndex(filteredRooms.length > 0 ? 0 : -1)
            } else if (filteredRooms.length > 0) {
                setHighlightedIndex((prev) => (prev + 1) % filteredRooms.length)
            }
            return
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault()
            if (!isOpen) {
                setIsOpen(true)
                setHighlightedIndex(filteredRooms.length > 0 ? filteredRooms.length - 1 : -1)
            } else if (filteredRooms.length > 0) {
                setHighlightedIndex((prev) => (prev - 1 + filteredRooms.length) % filteredRooms.length)
            }
            return
        }

        if (event.key === 'Enter' && isOpen) {
            event.preventDefault()
            if (highlightedIndex >= 0 && highlightedIndex < filteredRooms.length) {
                selectRoom(filteredRooms[highlightedIndex])
            } else if (isFiltering && filteredRooms.length === 1) {
                selectRoom(filteredRooms[0])
            } else {
                const cleaned = normalizeUhValue(value)
                if (cleaned !== value) onChange(cleaned)
                setIsOpen(false)
                setIsFiltering(false)
            }
            return
        }

        if (event.key === 'Escape' && isOpen) {
            event.preventDefault()
            setIsOpen(false)
            setIsFiltering(false)
            setHighlightedIndex(-1)
        }
    }

    const listboxId = `${id}-listbox`

    return (
        <div
            ref={containerRef}
            className={`quality-uh-combobox ${isOpen ? 'is-open' : ''}`}
            onBlur={(event) => {
                if (containerRef.current?.contains(event.relatedTarget as Node)) return
                setIsOpen(false)
                setIsFiltering(false)
                setHighlightedIndex(-1)
                const cleaned = normalizeUhValue(value)
                if (cleaned !== value) {
                    onChange(cleaned)
                }
            }}
        >
            <div className="quality-uh-input-wrap">
                <input
                    ref={inputRef}
                    id={id}
                    type="text"
                    role="combobox"
                    aria-expanded={isOpen}
                    aria-controls={listboxId}
                    aria-autocomplete="list"
                    autoComplete="off"
                    value={value}
                    placeholder="Digite ou selecione"
                    required={required}
                    className="quality-uh-input"
                    onFocus={() => {
                        setIsOpen(true)
                        setIsFiltering(false)
                    }}
                    onClick={() => {
                        setIsOpen(true)
                    }}
                    onChange={(event) => {
                        onChange(event.target.value)
                        setIsOpen(true)
                        setIsFiltering(true)
                        setHighlightedIndex(0)
                    }}
                    onKeyDown={handleKeyDown}
                />

                {value ? (
                    <button
                        type="button"
                        className="quality-uh-clear-btn"
                        aria-label="Limpar UH"
                        title="Limpar UH"
                        tabIndex={-1}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                            onChange('')
                            setIsOpen(true)
                            setIsFiltering(false)
                            setHighlightedIndex(-1)
                            inputRef.current?.focus()
                        }}
                    >
                        ×
                    </button>
                ) : null}

                <button
                    type="button"
                    className="quality-uh-toggle-btn"
                    aria-label={isOpen ? 'Fechar lista de UHs' : 'Abrir lista de UHs'}
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                        if (isOpen) {
                            setIsOpen(false)
                            setIsFiltering(false)
                        } else {
                            setIsOpen(true)
                            setIsFiltering(false)
                            setHighlightedIndex(-1)
                            inputRef.current?.focus()
                        }
                    }}
                >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 7.5L10 12.5L15 7.5" />
                    </svg>
                </button>
            </div>

            {isOpen ? (
                <ul
                    ref={listRef}
                    id={listboxId}
                    role="listbox"
                    aria-label="Lista de UHs"
                    className="quality-uh-dropdown"
                >
                    {filteredRooms.length > 0 ? (
                        filteredRooms.map((room, index) => {
                            const isSelected = room === normalizedValue
                            const isHighlighted = index === highlightedIndex
                            return (
                                <li key={room} role="option" aria-selected={isSelected}>
                                    <button
                                        type="button"
                                        className={`quality-uh-option ${isSelected ? 'is-selected' : ''} ${
                                            isHighlighted ? 'is-highlighted' : ''
                                        }`}
                                        onMouseDown={(event) => event.preventDefault()}
                                        onMouseEnter={() => setHighlightedIndex(index)}
                                        onClick={() => selectRoom(room)}
                                    >
                                        <span>UH {room}</span>
                                        {isSelected ? <span className="quality-uh-check" aria-hidden="true">✓</span> : null}
                                    </button>
                                </li>
                            )
                        })
                    ) : normalizedValue ? (
                        <li role="option" aria-selected={true}>
                            <button
                                type="button"
                                className="quality-uh-option is-custom"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => selectRoom(normalizedValue)}
                            >
                                <span>Usar UH {normalizedValue}</span>
                            </button>
                        </li>
                    ) : (
                        <li className="quality-uh-empty">Nenhuma UH encontrada</li>
                    )}
                </ul>
            ) : null}
        </div>
    )
}

export function QualityModule({
    view,
    permissions,
    selectedHotel,
    rooms,
    records,
    schedules,
    currentMonthKey,
    isLoading,
    isSavingNew,
    isSavingEdit,
    isSavingSchedule,
    externalFilterRequest,
    onNavigate,
    onSaveSchedule,
    onTransferSchedule,
    onCreateRecord,
    onUpdateRecord,
    onToggleNonConformityStatus,
    onRequestDelete,
    onNotify,
    formatDateBR,
    formatDateTimeBR,
    getMonthFromDate,
    getNowValues,
    downloadBlob,
}: QualityModuleProps) {
    const initialNow = useMemo(() => getNowValues(), [getNowValues])

    const canCreate = permissions.canCreateQuality
    const canEdit = permissions.canEditQuality
    const canDelete = permissions.canDeleteQuality
    const canManageCalendar = permissions.canManageQualityCalendar
    const canMarkReinspectionDone = permissions.canMarkQualityReinspectionDone
    const canReopenReinspection = permissions.canReopenQualityReinspection

    // ── Registration form state ──
    const [uh, setUh] = useState(rooms[0] ?? '')
    const [inspector, setInspector] = useState('')
    const [date, setDate] = useState(initialNow.date)
    const [autoTime, setAutoTime] = useState(initialNow.time)
    const [answers, setAnswers] = useState<Record<string, QualityAnswer | undefined>>(() => buildEmptyAnswers())
    const [nonConformities, setNonConformities] = useState<QualityNonConformity[]>([])
    const [note, setNote] = useState('')

    // ── Report filter state ──
    const [filterStartDate, setFilterStartDate] = useState(`${initialNow.month}-01`)
    const [filterEndDate, setFilterEndDate] = useState(initialNow.date)
    const [filterStatus, setFilterStatus] = useState<QualityStatusFilter>('Todos')
    const [filterReinspection, setFilterReinspection] = useState<QualityReinspectionFilter>('Todos')
    const [filterSector, setFilterSector] = useState<'Todos' | QualitySector>('Todos')
    const [filterSearch, setFilterSearch] = useState('')
    const [isFilterActive, setIsFilterActive] = useState(false)
    const [activePreset, setActivePreset] = useState<QualityPreset>(null)
    const [detailRecordKey, setDetailRecordKey] = useState<string | null>(null)

    // ── Edit modal state ──
    const [editingRecord, setEditingRecord] = useState<QualityInspectionRecord | null>(null)
    const [editUh, setEditUh] = useState(rooms[0] ?? '')
    const [editInspector, setEditInspector] = useState('')
    const [editDate, setEditDate] = useState(initialNow.date)
    const [editTime, setEditTime] = useState(initialNow.time)
    const [editAnswers, setEditAnswers] = useState<Record<string, QualityAnswer | undefined>>(() =>
        buildAllConformeAnswers(),
    )
    const [editNonConformities, setEditNonConformities] = useState<QualityNonConformity[]>([])
    const [editNote, setEditNote] = useState('')

    // ── Reinspection closing observation modal state ──
    const [closingModal, setClosingModal] = useState<
        | {
              mode: 'toggle-nc'
              record: QualityInspectionRecord
              nc: QualityNonConformity
              note: string
          }
        | {
              mode: 'edit-save'
              record: QualityInspectionRecord
              updates: {
                  uh: string
                  inspector: string
                  date: string
                  month: string
                  time: string
                  answers: Record<string, QualityAnswer>
                  nonConformities: QualityNonConformity[]
                  status: QualityOverallStatus
                  conformityPercent: number
                  note: string
              }
              closedNcIds: string[]
              closedItems: ReinspectionClosingModalItem[]
              note: string
          }
        | {
              mode: 'create-save'
              payload: Omit<
                  QualityInspectionRecord,
                  'id' | 'firestoreId' | 'ownerId' | 'recordType' | 'createdAt' | 'updatedAt' | 'createdByEmail' | 'updatedByEmail'
              >
              closedNcIds: string[]
              closedItems: ReinspectionClosingModalItem[]
              note: string
          }
        | null
    >(null)
    const [isSavingClosing, setIsSavingClosing] = useState(false)

    useEffect(() => {
        if (view !== 'register') return

        const syncAutoTime = () => {
            setAutoTime(getNowValues().time)
        }

        syncAutoTime()
        const timer = window.setInterval(syncAutoTime, 15000)
        return () => window.clearInterval(timer)
    }, [view, getNowValues])

    useEffect(() => {
        if (rooms.length > 0) {
            setUh((current) => (rooms.includes(current) ? current : rooms[0]))
            setEditUh((current) => (rooms.includes(current) ? current : rooms[0]))
        }
    }, [rooms])

    useEffect(() => {
        if (!externalFilterRequest) return
        const { filter } = externalFilterRequest
        setFilterStartDate(filter.startDate ?? `${getNowValues().month}-01`)
        setFilterEndDate(filter.endDate ?? getNowValues().date)
        setFilterStatus(filter.status ?? 'Todos')
        setFilterReinspection(filter.reinspection ?? 'Todos')
        setFilterSector(filter.sector ?? 'Todos')
        setFilterSearch(filter.search ?? '')
        setIsFilterActive(filter.active)
        setActivePreset(null)
    }, [externalFilterRequest, getNowValues])

    // ── Current month records & analytics ──
    const currentMonthRecords = useMemo(
        () =>
            records.filter((record) => {
                const recordMonth = record.month || getMonthFromDate(record.date)
                return recordMonth === currentMonthKey
            }),
        [records, currentMonthKey, getMonthFromDate],
    )

    const monthStats = useMemo(() => {
        const total = currentMonthRecords.length
        const conformes = currentMonthRecords.filter((r) => r.status === 'Conforme').length
        const naoConformes = total - conformes
        const pendingUhs = currentMonthRecords.filter((r) => isQualityReinspectionPending(r)).length
        const okUhs = currentMonthRecords.filter((r) => isQualityReinspectionCompleted(r)).length
        const totalPendingNcs = currentMonthRecords.reduce(
            (acc, rec) => acc + getPendingReinspectionsCount(rec),
            0,
        )
        const avgConformity =
            total > 0
                ? Math.round(
                      currentMonthRecords.reduce((acc, rec) => acc + rec.conformityPercent, 0) / total,
                  )
                : 0
        const activeDays = new Set(currentMonthRecords.map((r) => r.date)).size
        const averagePerDay = activeDays > 0 ? total / activeDays : 0

        return {
            total,
            conformes,
            naoConformes,
            pendingUhs,
            okUhs,
            totalPendingNcs,
            avgConformity,
            averagePerDay,
        }
    }, [currentMonthRecords])

    const qualityAnalytics = useMemo(() => {
        const now = new Date()
        now.setHours(0, 0, 0, 0)

        const categoryBreakdown = QUALITY_CHECKLIST_CATEGORIES.map((category) => {
            let cCount = 0
            let ncCount = 0
            let naCount = 0

            currentMonthRecords.forEach((record) => {
                category.items.forEach((item) => {
                    const ans = record.answers[item.id]
                    if (ans === 'C') cCount += 1
                    else if (ans === 'NC') ncCount += 1
                    else if (ans === 'NA') naCount += 1
                })
            })

            const applicable = cCount + ncCount
            const percent = applicable > 0 ? Math.round((cCount / applicable) * 100) : 100

            return {
                id: category.id,
                title: category.title,
                shortTitle: category.shortTitle,
                cCount,
                ncCount,
                naCount,
                applicable,
                percent,
            }
        })

        const sectorCounts = new Map<QualitySector, { total: number; pending: number }>()
        const pendingList: Array<{
            id: number
            uh: string
            inspector: string
            pendingCount: number
            sectors: string[]
            daysPending: number
        }> = []

        currentMonthRecords.forEach((record) => {
            record.nonConformities.forEach((nc) => {
                const entry = sectorCounts.get(nc.sector) ?? { total: 0, pending: 0 }
                entry.total += 1
                if (nc.reinspectionStatus === 'Pendente') {
                    entry.pending += 1
                }
                sectorCounts.set(nc.sector, entry)
            })

            const pendingCount = getPendingReinspectionsCount(record)
            if (isQualityReinspectionPending(record)) {
                const pendingDate = new Date(`${record.date}T00:00:00`)
                pendingDate.setHours(0, 0, 0, 0)
                const daysPending = Math.max(0, Math.floor((now.getTime() - pendingDate.getTime()) / 86400000))
                const sectors = Array.from(
                    new Set(
                        record.nonConformities
                            .filter((nc) => nc.reinspectionStatus === 'Pendente')
                            .map((nc) => nc.sector),
                    ),
                )

                pendingList.push({
                    id: record.id,
                    uh: record.uh,
                    inspector: record.inspector || 'Não informado',
                    pendingCount: Math.max(1, pendingCount),
                    sectors,
                    daysPending,
                })
            }
        })

        const topSectors = [...sectorCounts.entries()]
            .map(([sector, stats]) => ({ sector, ...stats }))
            .sort((a, b) => b.pending - a.pending || b.total - a.total)

        const priorityPending = pendingList
            .sort((a, b) => b.daysPending - a.daysPending || b.pendingCount - a.pendingCount)
            .slice(0, 5)

        return {
            categoryBreakdown,
            topSectors,
            priorityPending,
        }
    }, [currentMonthRecords])

    // ── Filtered report records ──
    const viewedRecords = useMemo(() => {
        return records.filter((record) => {
            if (!isFilterActive) return true

            if (filterStartDate && record.date < filterStartDate) return false
            if (filterEndDate && record.date > filterEndDate) return false
            if (filterStatus !== 'Todos' && record.status !== filterStatus) return false

            if (filterReinspection !== 'Todos') {
                if (filterReinspection === 'Pendentes' && !isQualityReinspectionPending(record)) {
                    return false
                }
                if (filterReinspection === 'OK' && !isQualityReinspectionCompleted(record)) {
                    return false
                }
            }

            if (filterSector !== 'Todos') {
                const hasSector = record.nonConformities.some((nc) => nc.sector === filterSector)
                if (!hasSector) return false
            }

            const term = filterSearch.trim().toLowerCase()
            if (term) {
                const uhMatch = record.uh.toLowerCase().includes(term)
                const inspectorMatch = record.inspector.toLowerCase().includes(term)
                const housekeeperMatch = (record.housekeeper ?? '').toLowerCase().includes(term)
                const noteMatch = record.note.toLowerCase().includes(term)
                const ncMatch = record.nonConformities.some(
                    (nc) =>
                        nc.problem.toLowerCase().includes(term) ||
                        nc.sector.toLowerCase().includes(term) ||
                        (nc.reinspectionClosingNote ?? '').toLowerCase().includes(term),
                )
                if (!uhMatch && !inspectorMatch && !housekeeperMatch && !noteMatch && !ncMatch) {
                    return false
                }
            }

            return true
        })
    }, [
        records,
        isFilterActive,
        filterStartDate,
        filterEndDate,
        filterStatus,
        filterReinspection,
        filterSector,
        filterSearch,
    ])

    const formSummary = useMemo(
        () => evaluateQualityAnswers(answers, nonConformities),
        [answers, nonConformities],
    )

    const editSummary = useMemo(
        () => evaluateQualityAnswers(editAnswers, editNonConformities),
        [editAnswers, editNonConformities],
    )

    // ── Form handlers ──
    const handleSetAnswer = (itemId: string, answer: QualityAnswer) => {
        const nextAnswer: QualityAnswer | undefined =
            answers[itemId] === answer ? undefined : answer

        setAnswers((prev) => ({ ...prev, [itemId]: nextAnswer }))

        const item = QUALITY_ITEMS_BY_ID[itemId]
        if (!item) return

        if (nextAnswer === 'NC') {
            setNonConformities((prev) => {
                const alreadyLinked = prev.some((nc) => nc.itemId === itemId)
                if (alreadyLinked) return prev
                return [
                    ...prev,
                    {
                        id: createNcId(),
                        itemId,
                        problem: '',
                        sector: item.defaultSector,
                        reinspectionStatus: 'Pendente',
                    },
                ]
            })
        } else {
            // Remove auto-created empty NC row linked to this item if user switched away from NC or unmarked it
            setNonConformities((prev) =>
                prev.filter((nc) => !(nc.itemId === itemId && nc.problem.trim() === '')),
            )
        }
    }

    const handleMarkAllConforme = () => {
        if (formSummary.conformeCount === formSummary.totalItems) {
            setAnswers(buildEmptyAnswers())
            setNonConformities((prev) => prev.filter((nc) => nc.problem.trim() !== ''))
            onNotify('Todas as marcações do checklist foram desmarcadas.', 'info')
            return
        }

        setAnswers(buildAllConformeAnswers())
        setNonConformities((prev) => prev.filter((nc) => nc.problem.trim() !== ''))
        onNotify('Todos os 12 itens marcados como Conforme (C).', 'info')
    }

    const handleAddManualNc = () => {
        setNonConformities((prev) => [
            ...prev,
            {
                id: createNcId(),
                problem: '',
                sector: 'Governança',
                reinspectionStatus: 'Pendente',
            },
        ])
    }

    const handleUpdateNc = (
        ncId: string,
        patch: Partial<Pick<QualityNonConformity, 'problem' | 'sector' | 'reinspectionStatus'>>,
    ) => {
        setNonConformities((prev) =>
            prev.map((nc) => (nc.id === ncId ? { ...nc, ...patch } : nc)),
        )
    }

    const handleRemoveNc = (ncId: string) => {
        setNonConformities((prev) => prev.filter((nc) => nc.id !== ncId))
    }

    const handleSubmitNew = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        const normalizedUh = normalizeUhValue(uh)
        if (!normalizedUh || !inspector.trim() || !date) {
            onNotify('Preencha UH, inspetor(a) da qualidade e data para salvar.', 'aviso')
            return
        }

        const missingItems = ALL_QUALITY_ITEMS.filter((item) => !answers[item.id])
        if (missingItems.length > 0) {
            onNotify(
                `Avalie todos os itens do checklist antes de salvar (${missingItems.length} pendente${missingItems.length > 1 ? 's' : ''}).`,
                'aviso',
            )
            return
        }

        const cleanedNcs: QualityNonConformity[] = nonConformities.map((nc) => {
            const linkedLabel = nc.itemId ? QUALITY_ITEMS_BY_ID[nc.itemId]?.label : undefined
            const trimmedProblem = nc.problem.trim()
            return {
                ...nc,
                problem: trimmedProblem || (linkedLabel ? `NC: ${linkedLabel}` : ''),
            }
        }).filter((nc) => nc.problem.length > 0)

        if (formSummary.nonConformeCount > 0 && cleanedNcs.length === 0) {
            onNotify('Descreva o problema no Registro de NÃO Conformidades.', 'aviso')
            return
        }

        const completeAnswers: Record<string, QualityAnswer> = {}
        ALL_QUALITY_ITEMS.forEach((item) => {
            completeAnswers[item.id] = answers[item.id] ?? 'NA'
        })

        const evaluation = evaluateQualityAnswers(completeAnswers, cleanedNcs)
        const submissionNow = getNowValues()
        const createPayload = {
            hotel: selectedHotel,
            uh: normalizedUh,
            inspector: inspector.trim(),
            date,
            month: getMonthFromDate(date),
            time: submissionNow.time,
            answers: completeAnswers,
            nonConformities: cleanedNcs,
            status: evaluation.status,
            conformityPercent: evaluation.conformityPercent,
            note: note.trim(),
        }

        const closedNcsOnCreate = cleanedNcs.filter((nc) => nc.reinspectionStatus === 'OK')
        if (closedNcsOnCreate.length > 0) {
            setClosingModal({
                mode: 'create-save',
                payload: createPayload,
                closedNcIds: closedNcsOnCreate.map((nc) => nc.id),
                closedItems: closedNcsOnCreate.map((nc) => ({
                    id: nc.id,
                    label: nc.problem,
                    meta: `Setor: ${nc.sector}`,
                })),
                note: '',
            })
            return
        }

        const saved = await onCreateRecord(createPayload)

        if (saved) {
            const now = getNowValues()
            setInspector('')
            setDate(now.date)
            setAutoTime(now.time)
            setAnswers(buildEmptyAnswers())
            setNonConformities([])
            setNote('')
        }
    }

    // ── Edit modal handlers ──
    const openEditModal = (record: QualityInspectionRecord) => {
        if (!canEdit) {
            onNotify('Apenas contas com hierarquia Qualidade podem editar auditorias.', 'aviso')
            return
        }
        setEditingRecord(record)
        setEditUh(record.uh)
        setEditInspector(record.inspector)
        setEditDate(record.date)
        setEditTime(record.time)
        const mergedAnswers: Record<string, QualityAnswer | undefined> = {}
        ALL_QUALITY_ITEMS.forEach((item) => {
            mergedAnswers[item.id] = record.answers[item.id] ?? 'NA'
        })
        setEditAnswers(mergedAnswers)
        setEditNonConformities(record.nonConformities.map((nc) => ({ ...nc })))
        setEditNote(record.note)
    }

    const closeEditModal = () => {
        setEditingRecord(null)
    }

    const handleEditSetAnswer = (itemId: string, answer: QualityAnswer) => {
        const nextAnswer: QualityAnswer | undefined =
            editAnswers[itemId] === answer ? undefined : answer

        setEditAnswers((prev) => ({ ...prev, [itemId]: nextAnswer }))
        const item = QUALITY_ITEMS_BY_ID[itemId]
        if (!item) return

        if (nextAnswer === 'NC') {
            setEditNonConformities((prev) => {
                if (prev.some((nc) => nc.itemId === itemId)) return prev
                return [
                    ...prev,
                    {
                        id: createNcId(),
                        itemId,
                        problem: '',
                        sector: item.defaultSector,
                        reinspectionStatus: 'Pendente',
                    },
                ]
            })
        } else {
            setEditNonConformities((prev) =>
                prev.filter((nc) => !(nc.itemId === itemId && nc.problem.trim() === '')),
            )
        }
    }

    const handleEditSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!editingRecord) return

        const normalizedEditUh = normalizeUhValue(editUh)
        if (!normalizedEditUh || !editInspector.trim() || !editDate) {
            onNotify('Preencha UH, inspetor(a) e data para atualizar.', 'aviso')
            return
        }

        const missingItems = ALL_QUALITY_ITEMS.filter((item) => !editAnswers[item.id])
        if (missingItems.length > 0) {
            onNotify(
                `Avalie todos os itens do checklist antes de salvar (${missingItems.length} pendente${missingItems.length > 1 ? 's' : ''}).`,
                'aviso',
            )
            return
        }

        const cleanedNcs: QualityNonConformity[] = editNonConformities
            .map((nc) => {
                const linkedLabel = nc.itemId ? QUALITY_ITEMS_BY_ID[nc.itemId]?.label : undefined
                return {
                    ...nc,
                    problem: nc.problem.trim() || (linkedLabel ? `NC: ${linkedLabel}` : ''),
                }
            })
            .filter((nc) => nc.problem.length > 0)

        if (editSummary.nonConformeCount > 0 && cleanedNcs.length === 0) {
            onNotify('Descreva o problema no Registro de NÃO Conformidades.', 'aviso')
            return
        }

        const completeEditAnswers: Record<string, QualityAnswer> = {}
        ALL_QUALITY_ITEMS.forEach((item) => {
            completeEditAnswers[item.id] = editAnswers[item.id] ?? 'NA'
        })

        const evaluation = evaluateQualityAnswers(completeEditAnswers, cleanedNcs)
        const editUpdates = {
            uh: normalizedEditUh,
            inspector: editInspector.trim(),
            date: editDate,
            month: getMonthFromDate(editDate),
            time: editTime,
            answers: completeEditAnswers,
            nonConformities: cleanedNcs,
            status: evaluation.status,
            conformityPercent: evaluation.conformityPercent,
            note: editNote.trim(),
        }

        const previousNcStatusById = new Map(
            editingRecord.nonConformities.map((nc) => [nc.id, nc.reinspectionStatus]),
        )
        const newlyClosedNcs = cleanedNcs.filter(
            (nc) =>
                nc.reinspectionStatus === 'OK' &&
                previousNcStatusById.get(nc.id) !== 'OK',
        )

        if (newlyClosedNcs.length > 0) {
            setClosingModal({
                mode: 'edit-save',
                record: editingRecord,
                updates: editUpdates,
                closedNcIds: newlyClosedNcs.map((nc) => nc.id),
                closedItems: newlyClosedNcs.map((nc) => ({
                    id: nc.id,
                    label: nc.problem,
                    meta: `Setor: ${nc.sector}`,
                })),
                note: newlyClosedNcs.length === 1 ? (newlyClosedNcs[0].reinspectionClosingNote ?? '') : '',
            })
            return
        }

        const updated = await onUpdateRecord(editingRecord, editUpdates)

        if (updated) {
            closeEditModal()
        }
    }

    const handleConfirmClosingModal = async () => {
        if (!closingModal) return
        const trimmedNote = closingModal.note.trim()

        setIsSavingClosing(true)
        try {
            if (closingModal.mode === 'toggle-nc') {
                await onToggleNonConformityStatus(
                    closingModal.record,
                    closingModal.nc.id,
                    'OK',
                    trimmedNote,
                )
                setClosingModal(null)
            } else if (closingModal.mode === 'edit-save') {
                const closedIdSet = new Set(closingModal.closedNcIds)
                const nextNcs = closingModal.updates.nonConformities.map((nc) =>
                    closedIdSet.has(nc.id)
                        ? {
                              ...nc,
                              reinspectionClosingNote: trimmedNote || undefined,
                          }
                        : nc,
                )
                const updated = await onUpdateRecord(closingModal.record, {
                    ...closingModal.updates,
                    nonConformities: nextNcs,
                })
                if (updated) {
                    setClosingModal(null)
                    closeEditModal()
                }
            } else {
                const closedIdSet = new Set(closingModal.closedNcIds)
                const nextNcs = closingModal.payload.nonConformities.map((nc) =>
                    closedIdSet.has(nc.id)
                        ? {
                              ...nc,
                              reinspectionClosingNote: trimmedNote || undefined,
                          }
                        : nc,
                )
                const saved = await onCreateRecord({
                    ...closingModal.payload,
                    nonConformities: nextNcs,
                })
                if (saved) {
                    const now = getNowValues()
                    setInspector('')
                    setDate(now.date)
                    setAutoTime(now.time)
                    setAnswers(buildEmptyAnswers())
                    setNonConformities([])
                    setNote('')
                    setClosingModal(null)
                }
            }
        } finally {
            setIsSavingClosing(false)
        }
    }

    // ── Report filter shortcuts ──
    const applyDatePreset = (preset: 'today' | 'week' | 'month') => {
        const now = new Date()
        const end = now.toISOString().slice(0, 10)
        if (preset === 'today') {
            setFilterStartDate(end)
            setFilterEndDate(end)
        } else if (preset === 'week') {
            const start = new Date(now)
            start.setDate(start.getDate() - 6)
            setFilterStartDate(start.toISOString().slice(0, 10))
            setFilterEndDate(end)
        } else {
            const start = new Date(now.getFullYear(), now.getMonth(), 1)
            setFilterStartDate(start.toISOString().slice(0, 10))
            setFilterEndDate(end)
        }
        setActivePreset(preset)
        setIsFilterActive(true)
    }

    const clearFilters = () => {
        const now = getNowValues()
        setFilterStartDate(`${now.month}-01`)
        setFilterEndDate(now.date)
        setFilterStatus('Todos')
        setFilterReinspection('Todos')
        setFilterSector('Todos')
        setFilterSearch('')
        setIsFilterActive(false)
        setActivePreset(null)
    }

    const goToFilteredReport = (preset: Partial<QualityReportFilterPreset>) => {
        const now = getNowValues()
        setFilterStartDate(preset.startDate ?? `${now.month}-01`)
        setFilterEndDate(preset.endDate ?? now.date)
        setFilterStatus(preset.status ?? 'Todos')
        setFilterReinspection(preset.reinspection ?? 'Todos')
        setFilterSector(preset.sector ?? 'Todos')
        setFilterSearch(preset.search ?? '')
        setIsFilterActive(true)
        setActivePreset(null)
        onNavigate('report')
    }

    const activeDetailRecord = useMemo(() => {
        if (!detailRecordKey) return null
        return records.find((record) => (record.firestoreId ?? String(record.id)) === detailRecordKey) ?? null
    }, [records, detailRecordKey])

    useEffect(() => {
        if ((view === 'checklist-detail' || view === 'nc-detail') && !activeDetailRecord) {
            onNavigate('report')
        }
    }, [view, activeDetailRecord, onNavigate])

    const openRecordDetailPage = (
        record: QualityInspectionRecord,
        targetView: 'checklist-detail' | 'nc-detail',
    ) => {
        setDetailRecordKey(record.firestoreId ?? String(record.id))
        onNavigate(targetView)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    // ── Exports (CSV & Excel with 2 sheets) ──
    const exportStats = useMemo(() => {
        const conformes = viewedRecords.filter((r) => r.status === 'Conforme').length
        const naoConformes = viewedRecords.length - conformes
        const pendingReinspections = viewedRecords.reduce(
            (acc, rec) => acc + getPendingReinspectionsCount(rec),
            0,
        )
        return { conformes, naoConformes, pendingReinspections }
    }, [viewedRecords])

    const buildExportData = () => {
        const inspectionRows = viewedRecords.map((item) => {
            const counts = evaluateQualityAnswers(item.answers, item.nonConformities)
            const pendingCount = getPendingReinspectionsCount(item)
            const reinspectionLabel =
                item.status === 'Conforme'
                    ? '-'
                    : pendingCount > 0
                        ? `Pendente (${pendingCount})`
                        : 'OK'

            const row: Record<string, string | number> = {
                Unidade: item.hotel === 'express' ? 'Pajuçara Express' : 'Pajuçara Praia Hotel',
                UH: item.uh,
                Data: formatDateBR(item.date),
                Hora: item.time,
                'Inspetor(a)': item.inspector,
                'Resultado Geral': item.status,
                'Conformidade (%)': `${item.conformityPercent}%`,
                'Itens C': counts.conformeCount,
                'Itens NC': counts.nonConformeCount,
                'Itens NA': counts.naCount,
                'Status Reinspeção': reinspectionLabel,
                'Não Conformidades': item.nonConformities
                    .map((nc) => `${nc.problem} [${nc.sector} - ${nc.reinspectionStatus}]`)
                    .join(' | '),
                'Obs. Fechamento Reinspeção':
                    item.nonConformities
                        .map((nc) => nc.reinspectionClosingNote?.trim())
                        .filter((val): val is string => Boolean(val))
                        .join(' | ') || '-',
                Observação: item.note || '',
            }

            ALL_QUALITY_ITEMS.forEach((checkItem, idx) => {
                row[`Item ${idx + 1}`] = item.answers[checkItem.id] ?? '-'
            })

            return row
        })

        const ncRows: Array<Record<string, string>> = []
        viewedRecords.forEach((item) => {
            item.nonConformities.forEach((nc) => {
                ncRows.push({
                    Unidade: item.hotel === 'express' ? 'Pajuçara Express' : 'Pajuçara Praia Hotel',
                    UH: item.uh,
                    Data: formatDateBR(item.date),
                    'Inspetor(a)': item.inspector,
                    'Problema Identificado': nc.problem,
                    'Setor Acionado': nc.sector,
                    'Status Reinspeção': nc.reinspectionStatus,
                    'Reinspecionado em': nc.reinspectedAt ? formatDateTimeBR(nc.reinspectedAt) : '-',
                    'Observação de Fechamento': nc.reinspectionClosingNote || '-',
                })
            })
        })

        return { inspectionRows, ncRows }
    }

    const handleExportCsv = () => {
        const { inspectionRows } = buildExportData()
        if (!inspectionRows.length) {
            onNotify('Não há inspeções da qualidade nos filtros atuais para exportar.', 'aviso')
            return
        }

        const headers = Object.keys(inspectionRows[0])
        const escapeCsv = (value: string) => `"${value.replaceAll('"', '""')}"`
        const lines = [
            headers.join(';'),
            ...inspectionRows.map((row) =>
                headers.map((h) => escapeCsv(String(row[h] ?? ''))).join(';'),
            ),
        ]

        downloadBlob('\uFEFF' + lines.join('\n'), 'relatorio-qualidade-uhs.csv', 'text/csv;charset=utf-8;')
        onNotify('CSV da Inspeção da Qualidade exportado com sucesso.', 'sucesso')
    }

    const handleExportExcel = async () => {
        const { inspectionRows, ncRows } = buildExportData()
        if (!inspectionRows.length) {
            onNotify('Não há inspeções da qualidade nos filtros atuais para exportar.', 'aviso')
            return
        }

        try {
            const XLSX = await import('xlsx')
            const workbook = XLSX.utils.book_new()

            const mainSheet = XLSX.utils.json_to_sheet(inspectionRows)
            mainSheet['!cols'] = [
                { wch: 24 },
                { wch: 8 },
                { wch: 12 },
                { wch: 8 },
                { wch: 22 },
                { wch: 16 },
                { wch: 16 },
                { wch: 9 },
                { wch: 9 },
                { wch: 9 },
                { wch: 18 },
                { wch: 44 },
                { wch: 36 },
                { wch: 30 },
            ]
            XLSX.utils.book_append_sheet(workbook, mainSheet, 'Inspeções Qualidade')

            const ncSheetData =
                ncRows.length > 0
                    ? ncRows
                    : [
                          {
                              Unidade: '-',
                              UH: '-',
                              Data: '-',
                              'Inspetor(a)': '-',
                              'Problema Identificado': 'Nenhuma não conformidade no período',
                              'Setor Acionado': '-',
                              'Status Reinspeção': '-',
                              'Reinspecionado em': '-',
                              'Observação de Fechamento': '-',
                          },
                      ]
            const ncSheet = XLSX.utils.json_to_sheet(ncSheetData)
            ncSheet['!cols'] = [
                { wch: 24 },
                { wch: 8 },
                { wch: 12 },
                { wch: 22 },
                { wch: 42 },
                { wch: 20 },
                { wch: 18 },
                { wch: 20 },
                { wch: 36 },
            ]
            XLSX.utils.book_append_sheet(workbook, ncSheet, 'Não Conformidades')

            XLSX.writeFile(workbook, 'relatorio-qualidade-uhs.xlsx', { bookSST: true })
            onNotify('Excel da Inspeção da Qualidade exportado com sucesso.', 'sucesso')
        } catch {
            onNotify('Não foi possível gerar o Excel da qualidade neste momento.', 'aviso')
        }
    }

    return (
        <>
            {/* ══════════════════════════════════════════════════
                CALENDAR VIEW
               ══════════════════════════════════════════════════ */}
            {view === 'calendar' ? (
                <QualityCalendar
                    key={selectedHotel}
                    rooms={rooms}
                    records={records}
                    schedules={schedules}
                    isSaving={isSavingSchedule}
                    readOnly={!canManageCalendar}
                    onSaveSchedule={onSaveSchedule}
                    onTransferSchedule={onTransferSchedule}
                    onNotify={onNotify}
                    formatDateBR={formatDateBR}
                    getNowValues={getNowValues}
                />
            ) : null}

            {/* ══════════════════════════════════════════════════
                OVERVIEW VIEW
               ══════════════════════════════════════════════════ */}
            {view === 'overview' ? (
                <>
                    <section className="stats-row" aria-label="Resumo mensal da qualidade">
                        <button
                            type="button"
                            className="stat-card interactive"
                            onClick={() => goToFilteredReport({ status: 'Todos', reinspection: 'Todos' })}
                        >
                            <span className="stat-label">Auditorias no mês</span>
                            <strong className="stat-value">{monthStats.total}</strong>
                            <span className="stat-foot">
                                Média de {monthStats.averagePerDay.toFixed(1)}/dia
                            </span>
                        </button>

                        <div className="stat-card">
                            <span className="stat-label">Índice de conformidade</span>
                            <strong className="stat-value">{monthStats.avgConformity}%</strong>
                            <div className="progress-bar-container">
                                <div
                                    className="progress-fill"
                                    style={{ width: `${monthStats.avgConformity}%` }}
                                />
                            </div>
                            <span className="stat-foot">
                                {monthStats.conformes} UHs 100% conformes
                            </span>
                        </div>

                        <button
                            type="button"
                            className="stat-card danger interactive"
                            onClick={() => goToFilteredReport({ status: 'Não Conforme', reinspection: 'Todos' })}
                        >
                            <span className="stat-label">UHs Não Conformes</span>
                            <strong className="stat-value">{monthStats.naoConformes}</strong>
                            <span className="stat-foot">
                                {monthStats.okUhs} OK · {monthStats.pendingUhs} pend.
                            </span>
                        </button>

                        <button
                            type="button"
                            className="stat-card warning interactive"
                            onClick={() => goToFilteredReport({ status: 'Não Conforme', reinspection: 'Pendentes' })}
                        >
                            <span className="stat-label">Reinspeções pendentes</span>
                            <strong className="stat-value">{monthStats.totalPendingNcs}</strong>
                            <span className="stat-foot">Ver fila de reinspeção →</span>
                        </button>
                    </section>

                    <section className="overview-panels-grid">
                        <article className="insight-card">
                            <div className="insight-head">
                                <h3>Conformidade por categoria</h3>
                                <span>4 pilares do checklist</span>
                            </div>
                            <div className="quality-category-bars">
                                {qualityAnalytics.categoryBreakdown.map((cat) => (
                                    <div key={cat.id} className="quality-cat-bar-row">
                                        <div className="quality-cat-bar-head">
                                            <strong>{cat.title}</strong>
                                            <span>
                                                {cat.applicable > 0 ? `${cat.percent}%` : 'Sem dados'}
                                                {cat.ncCount > 0 ? (
                                                    <em className="quality-nc-inline"> · {cat.ncCount} NC</em>
                                                ) : null}
                                            </span>
                                        </div>
                                        <div className="progress-bar-container">
                                            <div
                                                className={`progress-fill ${cat.ncCount > 0 && cat.percent < 85 ? 'warn' : ''}`}
                                                style={{
                                                    width: `${cat.applicable > 0 ? cat.percent : 0}%`,
                                                }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </article>

                        <article className="insight-card priority-card">
                            <div className="insight-head">
                                <h3>Reinspeções pendentes</h3>
                                {qualityAnalytics.priorityPending.length > 0 ? (
                                    <button
                                        type="button"
                                        className="insight-link-btn"
                                        onClick={() =>
                                            goToFilteredReport({
                                                status: 'Não Conforme',
                                                reinspection: 'Pendentes',
                                            })
                                        }
                                    >
                                        Ver todas →
                                    </button>
                                ) : (
                                    <span>em dia</span>
                                )}
                            </div>

                            {!qualityAnalytics.priorityPending.length ? (
                                <p className="priority-empty">
                                    Nenhuma reinspeção pendente no período.
                                </p>
                            ) : (
                                <div className="priority-list" role="list">
                                    {qualityAnalytics.priorityPending.map((item) => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            className="priority-item"
                                            role="listitem"
                                            onClick={() =>
                                                goToFilteredReport({
                                                    status: 'Não Conforme',
                                                    reinspection: 'Pendentes',
                                                    search: item.uh,
                                                })
                                            }
                                        >
                                            <strong>UH {item.uh}</strong>
                                            <span>
                                                {item.sectors.length > 0
                                                    ? item.sectors.join(', ')
                                                    : item.inspector}{' '}
                                                · {item.pendingCount} NC
                                            </span>
                                            <em>{item.daysPending}d</em>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {qualityAnalytics.topSectors.length > 0 ? (
                                <div className="quality-sector-summary">
                                    <p className="quality-sector-summary-title">Setores acionados no mês</p>
                                    <div className="quality-sector-chips">
                                        {qualityAnalytics.topSectors.map((item) => (
                                            <button
                                                key={item.sector}
                                                type="button"
                                                className={`quality-sector-chip ${item.pending > 0 ? 'has-pending' : ''}`}
                                                onClick={() =>
                                                    goToFilteredReport({
                                                        sector: item.sector,
                                                        status: 'Não Conforme',
                                                    })
                                                }
                                            >
                                                <span>{item.sector}</span>
                                                <strong>
                                                    {item.total}
                                                    {item.pending > 0 ? ` (${item.pending} pend.)` : ''}
                                                </strong>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ) : null}
                        </article>
                    </section>
                </>
            ) : null}

            {/* ══════════════════════════════════════════════════
                REGISTER VIEW (CHECKLIST + NÃO CONFORMIDADES)
               ══════════════════════════════════════════════════ */}
            {view === 'register' && !canCreate ? (
                <section className="panel quality-restricted-panel">
                    <div className="empty-state">
                        <p>
                            <strong>Acesso restrito ao perfil Qualidade</strong>
                        </p>
                        <p>
                            Contas com hierarquia Governança podem visualizar auditorias da Qualidade e concluir reinspeções pendentes, mas não podem registrar novos checklists da Qualidade.
                        </p>
                        <button
                            type="button"
                            className="ghost-btn"
                            onClick={() => onNavigate('report')}
                        >
                            Ir para Auditorias & NCs
                        </button>
                    </div>
                </section>
            ) : null}

            {view === 'register' && canCreate ? (
                <section className="panel form-panel quality-form-panel">
                    <div className="panel-header quality-form-header">
                        <div className="quality-form-header-left">
                            <span className="icon" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M9 11l3 3L22 4" />
                                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                                </svg>
                            </span>
                            <div>
                                <h2>Checklist de Inspeção da Qualidade</h2>
                                <p className="quality-criteria-legend">
                                    Critérios: <strong>C</strong> = Conforme · <strong>NC</strong> = Não Conforme · <strong>NA</strong> = Não se Aplica
                                </p>
                            </div>
                        </div>
                        <div className="quality-header-right">
                            <span className="badge-count">
                                {formSummary.answeredCount}/{formSummary.totalItems} avaliados
                            </span>
                            <button
                                type="button"
                                className="ghost-btn quality-mark-all-btn"
                                onClick={handleMarkAllConforme}
                            >
                                {formSummary.conformeCount === formSummary.totalItems
                                    ? 'Desmarcar todos'
                                    : 'Marcar todos como C'}
                            </button>
                        </div>
                    </div>

                    <form onSubmit={handleSubmitNew} className="inspection-form quality-inspection-form">
                        <div className="quality-meta-grid">
                            <div className="quality-uh-field">
                                <label htmlFor="quality-uh-input">UH</label>
                                <UhCombobox
                                    id="quality-uh-input"
                                    value={uh}
                                    rooms={rooms}
                                    onChange={setUh}
                                    required
                                />
                            </div>

                            <label>
                                Inspetor(a) da Qualidade
                                <input
                                    type="text"
                                    value={inspector}
                                    onChange={(event) => setInspector(event.target.value)}
                                    placeholder="Quem realizou a inspeção"
                                    required
                                />
                            </label>

                            <label>
                                Data
                                <input
                                    type="date"
                                    value={date}
                                    onChange={(event) => setDate(event.target.value)}
                                    required
                                />
                            </label>

                            <label>
                                Hora (automática)
                                <input
                                    type="text"
                                    className="quality-auto-time-input"
                                    value={autoTime}
                                    readOnly
                                    tabIndex={-1}
                                    aria-label="Hora automática da inspeção"
                                />
                            </label>
                        </div>

                        {/* Checklist Categories */}
                        <div className="quality-checklist-groups">
                            {QUALITY_CHECKLIST_CATEGORIES.map((category) => (
                                <div key={category.id} className="quality-category-card">
                                    <div className="quality-category-head">
                                        <h3>{category.title}</h3>
                                    </div>

                                    <div className="quality-items-list">
                                        {category.items.map((item) => {
                                            const currentAnswer = answers[item.id]
                                            return (
                                                <div
                                                    key={item.id}
                                                    className={`quality-item-row ${
                                                        currentAnswer === 'NC'
                                                            ? 'is-nc'
                                                            : currentAnswer === 'C'
                                                                ? 'is-c'
                                                                : ''
                                                    }`}
                                                >
                                                    <p className="quality-item-label">{item.label}</p>
                                                    <div
                                                        className="quality-answer-group"
                                                        role="group"
                                                        aria-label={item.label}
                                                    >
                                                        {(['C', 'NC', 'NA'] as QualityAnswer[]).map((option) => (
                                                            <button
                                                                key={option}
                                                                type="button"
                                                                aria-pressed={currentAnswer === option}
                                                                title={
                                                                    currentAnswer === option
                                                                        ? `Desmarcar ${option}`
                                                                        : `Marcar ${option}`
                                                                }
                                                                className={`quality-ans-btn ans-${option.toLowerCase()} ${
                                                                    currentAnswer === option ? 'active' : ''
                                                                }`}
                                                                onClick={() => handleSetAnswer(item.id, option)}
                                                            >
                                                                {option}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Registro de NÃO Conformidades */}
                        <div className="quality-nc-section">
                            <div className="quality-nc-section-head">
                                <div>
                                    <h3>Registro de NÃO Conformidades</h3>
                                    <p>Problema Identificado → Setor Acionado → Status Reinspeção (OK / Pendente)</p>
                                </div>
                                <button
                                    type="button"
                                    className="ghost-btn quality-add-nc-btn"
                                    onClick={handleAddManualNc}
                                >
                                    + Adicionar NC
                                </button>
                            </div>

                            {nonConformities.length === 0 ? (
                                <p className="quality-nc-empty">
                                    Nenhuma não conformidade registrada. Ao marcar um item como <strong>NC</strong>, uma linha é criada automaticamente aqui.
                                </p>
                            ) : (
                                <div className="quality-nc-list">
                                    {nonConformities.map((nc, index) => {
                                        const linkedItem = nc.itemId ? QUALITY_ITEMS_BY_ID[nc.itemId] : null
                                        return (
                                            <div key={nc.id} className="quality-nc-row">
                                                {linkedItem ? (
                                                    <span className="quality-nc-linked-tag">
                                                        Item vinculado: {linkedItem.label}
                                                    </span>
                                                ) : null}
                                                <div className="quality-nc-fields">
                                                    <label className="quality-nc-problem-field">
                                                        Problema Identificado #{index + 1}
                                                        <input
                                                            type="text"
                                                            value={nc.problem}
                                                            onChange={(event) =>
                                                                handleUpdateNc(nc.id, { problem: event.target.value })
                                                            }
                                                            placeholder="Descreva a não conformidade encontrada..."
                                                            required
                                                        />
                                                    </label>

                                                    <label className="quality-nc-sector-field">
                                                        Setor Acionado
                                                        <select
                                                            value={nc.sector}
                                                            onChange={(event) =>
                                                                handleUpdateNc(nc.id, {
                                                                    sector: event.target.value as QualitySector,
                                                                })
                                                            }
                                                        >
                                                            {QUALITY_SECTORS.map((sector) => (
                                                                <option key={sector} value={sector}>
                                                                    {sector}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </label>

                                                    <div className="quality-nc-reinspection-field">
                                                        <span className="quality-nc-field-label">Status Reinspeção</span>
                                                        <div className="quality-reinspection-toggle">
                                                            <button
                                                                type="button"
                                                                className={`quality-reinsp-btn pending ${
                                                                    nc.reinspectionStatus === 'Pendente' ? 'active' : ''
                                                                }`}
                                                                onClick={() =>
                                                                    handleUpdateNc(nc.id, {
                                                                        reinspectionStatus: 'Pendente',
                                                                    })
                                                                }
                                                            >
                                                                Pendente
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={`quality-reinsp-btn ok ${
                                                                    nc.reinspectionStatus === 'OK' ? 'active' : ''
                                                                }`}
                                                                onClick={() =>
                                                                    handleUpdateNc(nc.id, {
                                                                        reinspectionStatus: 'OK',
                                                                    })
                                                                }
                                                            >
                                                                OK
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        className="quality-nc-remove-btn"
                                                        onClick={() => handleRemoveNc(nc.id)}
                                                        title="Remover não conformidade"
                                                        aria-label="Remover não conformidade"
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Live summary bar */}
                        <div className="quality-live-summary">
                            <div className="quality-live-metrics">
                                <span className="q-pill q-c">C: {formSummary.conformeCount}</span>
                                <span className="q-pill q-nc">NC: {formSummary.nonConformeCount}</span>
                                <span className="q-pill q-na">NA: {formSummary.naCount}</span>
                                <span className="q-pill q-score">
                                    Conformidade: {formSummary.conformityPercent}%
                                </span>
                            </div>
                            <span
                                className={
                                    formSummary.status === 'Conforme'
                                        ? 'status-conforme'
                                        : 'status-retrabalho'
                                }
                            >
                                {formSummary.status}
                            </span>
                        </div>

                        <label>
                            Observações gerais (opcional)
                            <textarea
                                value={note}
                                onChange={(event) => setNote(event.target.value)}
                                placeholder="Comentários adicionais da auditoria de qualidade..."
                                rows={3}
                            />
                        </label>

                        <button
                            type="submit"
                            className={isSavingNew ? 'save-btn is-saving' : 'save-btn'}
                            disabled={isSavingNew}
                        >
                            {isSavingNew ? 'Salvando inspeção...' : 'Salvar inspeção da qualidade'}
                        </button>
                    </form>
                </section>
            ) : null}

            {/* ══════════════════════════════════════════════════
                REPORT VIEW (FILTERS, EXPORTS, CARDS & REINSPECTION)
               ══════════════════════════════════════════════════ */}
            {view === 'report' ? (
                <section className="panel report-panel quality-report-panel">
                    <div className="panel-header">
                        <span className="icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M9 11l3 3L22 4" />
                                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                            </svg>
                        </span>
                        <h2>Relatório de Inspeção da Qualidade</h2>
                        <span className="badge-count">{viewedRecords.length} auditorias</span>
                    </div>

                    <div className="view-filters quality-report-filters">
                        <div className="quality-filter-bar">
                            <label className="filter-field">
                                De
                                <input
                                    type="date"
                                    value={filterStartDate}
                                    onChange={(event) => {
                                        setFilterStartDate(event.target.value)
                                        setIsFilterActive(true)
                                        setActivePreset(null)
                                    }}
                                />
                            </label>

                            <label className="filter-field">
                                Até
                                <input
                                    type="date"
                                    value={filterEndDate}
                                    onChange={(event) => {
                                        setFilterEndDate(event.target.value)
                                        setIsFilterActive(true)
                                        setActivePreset(null)
                                    }}
                                />
                            </label>

                            <label className="filter-field">
                                Resultado
                                <select
                                    value={filterStatus}
                                    onChange={(event) => {
                                        setFilterStatus(event.target.value as QualityStatusFilter)
                                        setIsFilterActive(true)
                                    }}
                                >
                                    <option value="Todos">Todos</option>
                                    <option value="Conforme">Conforme</option>
                                    <option value="Não Conforme">Não Conforme</option>
                                </select>
                            </label>

                            <label className="filter-field">
                                Reinspeção
                                <select
                                    value={filterReinspection}
                                    onChange={(event) => {
                                        setFilterReinspection(event.target.value as QualityReinspectionFilter)
                                        setIsFilterActive(true)
                                    }}
                                >
                                    <option value="Todos">Todas</option>
                                    <option value="Pendentes">Pendentes</option>
                                    <option value="OK">Reinspecionadas (OK)</option>
                                </select>
                            </label>

                            <label className="filter-field">
                                Setor Acionado
                                <select
                                    value={filterSector}
                                    onChange={(event) => {
                                        setFilterSector(event.target.value as 'Todos' | QualitySector)
                                        setIsFilterActive(true)
                                    }}
                                >
                                    <option value="Todos">Todos os setores</option>
                                    {QUALITY_SECTORS.map((sector) => (
                                        <option key={sector} value={sector}>
                                            {sector}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="filter-field filter-search-field">
                                Busca
                                <div className="quality-search-input-wrap">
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
                                        value={filterSearch}
                                        onChange={(event) => {
                                            setFilterSearch(event.target.value)
                                            setIsFilterActive(true)
                                        }}
                                        placeholder="UH, inspetor, problema..."
                                    />
                                </div>
                            </label>
                        </div>

                        <div className="quality-filter-actions">
                            <div className="quality-preset-pills">
                                <button
                                    type="button"
                                    className={`preset-btn ${activePreset === 'today' ? 'active' : ''}`}
                                    onClick={() => applyDatePreset('today')}
                                >
                                    Hoje
                                </button>
                                <button
                                    type="button"
                                    className={`preset-btn ${activePreset === 'week' ? 'active' : ''}`}
                                    onClick={() => applyDatePreset('week')}
                                >
                                    Últimos 7 dias
                                </button>
                                <button
                                    type="button"
                                    className={`preset-btn ${activePreset === 'month' ? 'active' : ''}`}
                                    onClick={() => applyDatePreset('month')}
                                >
                                    Este mês
                                </button>
                                {isFilterActive ? (
                                    <button
                                        type="button"
                                        className="ghost-btn quality-clear-btn"
                                        onClick={clearFilters}
                                    >
                                        Limpar filtros
                                    </button>
                                ) : null}
                            </div>

                            <div className="quality-export-actions">
                                <span className="quality-export-summary">
                                    {exportStats.conformes} conformes · {exportStats.naoConformes} NC ·{' '}
                                    {exportStats.pendingReinspections} pend.
                                </span>
                                <div className="quality-export-btns">
                                    <button
                                        type="button"
                                        className="ghost-btn quality-export-btn"
                                        onClick={handleExportCsv}
                                    >
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                            <polyline points="7 10 12 15 17 10" />
                                            <line x1="12" y1="15" x2="12" y2="3" />
                                        </svg>
                                        <span>CSV</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="ghost-btn quality-export-btn"
                                        onClick={handleExportExcel}
                                    >
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                            <polyline points="7 10 12 15 17 10" />
                                            <line x1="12" y1="15" x2="12" y2="3" />
                                        </svg>
                                        <span>Excel</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="records-list" role="list" aria-label="Lista de inspeções da qualidade">
                        {isLoading ? (
                            <p className="empty-state">Carregando inspeções da qualidade...</p>
                        ) : !viewedRecords.length ? (
                            <div className="empty-state">
                                <span className="empty-state-icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M9 11l3 3L22 4" />
                                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                                    </svg>
                                </span>
                                <p>Nenhuma inspeção da qualidade encontrada.</p>
                            </div>
                        ) : (
                            viewedRecords.map((record) => {
                                const cardKey = record.firestoreId ?? String(record.id)
                                const counts = evaluateQualityAnswers(record.answers, record.nonConformities)
                                const ncCount = record.nonConformities.length
                                const pendingCount = getPendingReinspectionsCount(record)
                                const isPending = isQualityReinspectionPending(record)
                                const isCompleted = isQualityReinspectionCompleted(record)

                                return (
                                    <article
                                        key={cardKey}
                                        className={`record-card quality-record-card ${
                                            isPending ? 'rework-pending-card' : ''
                                        } ${isCompleted ? 'rework-done-card' : ''}`}
                                        role="listitem"
                                    >
                                        <div className="record-top">
                                            <div className="quality-card-title-wrap">
                                                <strong>UH {record.uh}</strong>
                                                <span className="quality-score-badge">
                                                    {record.conformityPercent}%
                                                </span>
                                                {record.legacyPaperAudit ? (
                                                    <span
                                                        className="legacy-record-tag"
                                                        title="Auditoria transcrita do papel (retroativa)"
                                                    >
                                                        Papel
                                                    </span>
                                                ) : null}
                                            </div>
                                            <div className="record-top-badges">
                                                <span
                                                    className={
                                                        record.status === 'Conforme'
                                                            ? 'status-conforme'
                                                            : 'status-retrabalho'
                                                    }
                                                >
                                                    {record.status}
                                                </span>
                                                {record.status === 'Não Conforme' ? (
                                                    <span
                                                        className={
                                                            isPending
                                                                ? 'rework-state-badge pending'
                                                                : 'rework-state-badge done'
                                                        }
                                                    >
                                                        {isPending
                                                            ? `Pend. (${Math.max(1, pendingCount)})`
                                                            : 'Reinsp. OK'}
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="quality-record-meta">
                                            <p className="quality-meta-line" title={record.inspector || 'Não informado'}>
                                                <b>Inspetor(a):</b> {record.inspector || 'Não informado'}
                                            </p>
                                            <p className="quality-meta-line">
                                                <b>Data / Hora:</b> {formatDateBR(record.date)} às {record.time}
                                            </p>
                                            <p className="quality-meta-line">
                                                <b>Checklist:</b>{' '}
                                                <span className="quality-meta-counts">
                                                    {counts.conformeCount} C · {counts.nonConformeCount} NC · {counts.naCount} NA
                                                </span>
                                            </p>
                                            <p
                                                className="quality-meta-line quality-meta-note"
                                                title={record.note || 'Sem observação'}
                                            >
                                                <b>Observação:</b> {record.note || 'Sem observação'}
                                            </p>
                                            {(() => {
                                                const closingNotes = record.nonConformities
                                                    .map((nc) => nc.reinspectionClosingNote?.trim())
                                                    .filter((val): val is string => Boolean(val))
                                                if (closingNotes.length === 0) return null
                                                const combined = closingNotes.join(' · ')
                                                return (
                                                    <p
                                                        className="quality-meta-line quality-meta-closing-note"
                                                        title={combined}
                                                    >
                                                        <b>Fechamento reinspeção:</b> {combined}
                                                    </p>
                                                )
                                            })()}
                                        </div>

                                        <div className="quality-card-footer">
                                            <div className="quality-card-detail-actions">
                                                <button
                                                    type="button"
                                                    className="quality-detail-nav-btn"
                                                    onClick={() => openRecordDetailPage(record, 'checklist-detail')}
                                                >
                                                    <span className="quality-detail-nav-left">
                                                        <svg
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="1.9"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            aria-hidden="true"
                                                        >
                                                            <path d="M9 11l3 3L22 4" />
                                                            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                                                        </svg>
                                                        <span>Ver checklist completo</span>
                                                    </span>
                                                    <span className="quality-detail-nav-right">
                                                        <span className="quality-detail-nav-meta">
                                                            {counts.totalItems} itens
                                                        </span>
                                                        <span aria-hidden="true">→</span>
                                                    </span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`quality-detail-nav-btn ${
                                                        isPending
                                                            ? 'has-pending'
                                                            : ncCount > 0
                                                                ? 'has-nc'
                                                                : ''
                                                    }`}
                                                    onClick={() => openRecordDetailPage(record, 'nc-detail')}
                                                >
                                                    <span className="quality-detail-nav-left">
                                                        <svg
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="1.9"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            aria-hidden="true"
                                                        >
                                                            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                                                            <line x1="12" y1="9" x2="12" y2="13" />
                                                            <line x1="12" y1="17" x2="12.01" y2="17" />
                                                        </svg>
                                                        <span>Não conformidades</span>
                                                    </span>
                                                    <span className="quality-detail-nav-right">
                                                        <span className="quality-detail-nav-count">{ncCount}</span>
                                                        <span aria-hidden="true">→</span>
                                                    </span>
                                                </button>
                                            </div>

                                            {canEdit || canDelete ? (
                                                <div className="card-actions">
                                                    {canEdit ? (
                                                        <button
                                                            type="button"
                                                            className="card-btn"
                                                            onClick={() => openEditModal(record)}
                                                        >
                                                            Editar
                                                        </button>
                                                    ) : null}
                                                    {canDelete ? (
                                                        <button
                                                            type="button"
                                                            className="card-btn danger"
                                                            onClick={() => onRequestDelete(record.firestoreId)}
                                                            disabled={!record.firestoreId}
                                                        >
                                                            Excluir
                                                        </button>
                                                    ) : null}
                                                </div>
                                            ) : isPending && canMarkReinspectionDone ? (
                                                <div className="card-actions">
                                                    <button
                                                        type="button"
                                                        className="card-btn highlight"
                                                        disabled={!record.firestoreId}
                                                        onClick={() => {
                                                            const pendingNcs = record.nonConformities.filter(
                                                                (nc) => nc.reinspectionStatus === 'Pendente',
                                                            )
                                                            if (pendingNcs.length === 1) {
                                                                setClosingModal({
                                                                    mode: 'toggle-nc',
                                                                    record,
                                                                    nc: pendingNcs[0],
                                                                    note: pendingNcs[0].reinspectionClosingNote ?? '',
                                                                })
                                                            } else {
                                                                openRecordDetailPage(record, 'nc-detail')
                                                            }
                                                        }}
                                                    >
                                                        Marcar reinspeção feita
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    </article>
                                )
                            })
                        )}
                    </div>
                </section>
            ) : null}

            {/* ══════════════════════════════════════════════════
                CHECKLIST DETAIL PAGE (DEDICATED VIEW)
               ══════════════════════════════════════════════════ */}
            {view === 'checklist-detail' && activeDetailRecord ? (() => {
                const detailCounts = evaluateQualityAnswers(
                    activeDetailRecord.answers,
                    activeDetailRecord.nonConformities,
                )
                const detailPendingCount = getPendingReinspectionsCount(activeDetailRecord)
                const detailIsPending = isQualityReinspectionPending(activeDetailRecord)
                const detailNcCount = activeDetailRecord.nonConformities.length

                return (
                    <section className="panel quality-detail-panel" aria-label="Checklist completo da inspeção">
                        <div className="quality-detail-topbar">
                            <button
                                type="button"
                                className="ghost-btn quality-back-btn"
                                onClick={() => onNavigate('report')}
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                >
                                    <polyline points="15 18 9 12 15 6" />
                                </svg>
                                <span>Voltar para Auditorias</span>
                            </button>

                            <div className="quality-detail-topbar-actions">
                                <button
                                    type="button"
                                    className={`ghost-btn quality-switch-page-btn ${
                                        detailIsPending ? 'has-pending' : detailNcCount > 0 ? 'has-nc' : ''
                                    }`}
                                    onClick={() => {
                                        onNavigate('nc-detail')
                                        window.scrollTo({ top: 0, behavior: 'smooth' })
                                    }}
                                >
                                    <span>Ver Não Conformidades</span>
                                    <span className="quality-detail-nav-count">{detailNcCount}</span>
                                </button>
                                {canEdit ? (
                                    <button
                                        type="button"
                                        className="ghost-btn"
                                        onClick={() => openEditModal(activeDetailRecord)}
                                    >
                                        Editar
                                    </button>
                                ) : null}
                            </div>
                        </div>

                        <div className="panel-header quality-detail-header">
                            <div className="quality-form-header-left">
                                <span className="icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M9 11l3 3L22 4" />
                                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                                    </svg>
                                </span>
                                <div>
                                    <h2>Checklist Completo · UH {activeDetailRecord.uh}</h2>
                                    <p className="quality-criteria-legend">
                                        Auditoria realizada em {formatDateBR(activeDetailRecord.date)} às{' '}
                                        {activeDetailRecord.time} · {detailCounts.totalItems} itens avaliados
                                    </p>
                                </div>
                            </div>
                            <div className="record-top-badges">
                                <span className="quality-score-badge">
                                    {activeDetailRecord.conformityPercent}%
                                </span>
                                <span
                                    className={
                                        activeDetailRecord.status === 'Conforme'
                                            ? 'status-conforme'
                                            : 'status-retrabalho'
                                    }
                                >
                                    {activeDetailRecord.status}
                                </span>
                                {activeDetailRecord.status === 'Não Conforme' ? (
                                    <span
                                        className={
                                            detailIsPending
                                                ? 'rework-state-badge pending'
                                                : 'rework-state-badge done'
                                        }
                                    >
                                        {detailIsPending
                                            ? `Reinsp. Pendente (${Math.max(1, detailPendingCount)})`
                                            : 'Reinspeção OK'}
                                    </span>
                                ) : null}
                            </div>
                        </div>

                        <div className="quality-detail-summary">
                            <div className="quality-detail-info-grid">
                                <div className="quality-detail-info-item">
                                    <span>Inspetor(a)</span>
                                    <strong>{activeDetailRecord.inspector || 'Não informado'}</strong>
                                </div>
                                {activeDetailRecord.housekeeper ? (
                                    <div className="quality-detail-info-item">
                                        <span>Camareira</span>
                                        <strong>{activeDetailRecord.housekeeper}</strong>
                                    </div>
                                ) : null}
                                <div className="quality-detail-info-item">
                                    <span>Data e Hora</span>
                                    <strong>
                                        {formatDateBR(activeDetailRecord.date)} às {activeDetailRecord.time}
                                    </strong>
                                </div>
                                <div className="quality-detail-info-item">
                                    <span>Observação</span>
                                    <strong>{activeDetailRecord.note || 'Sem observação'}</strong>
                                </div>
                                {(() => {
                                    const closingNotes = activeDetailRecord.nonConformities
                                        .map((nc) => nc.reinspectionClosingNote?.trim())
                                        .filter((val): val is string => Boolean(val))
                                    if (closingNotes.length === 0) return null
                                    return (
                                        <div className="quality-detail-info-item">
                                            <span>Obs. de fechamento (reinspeção)</span>
                                            <strong>{closingNotes.join(' · ')}</strong>
                                        </div>
                                    )
                                })()}
                            </div>

                            <div className="quality-live-metrics">
                                <span className="q-pill q-c">C: {detailCounts.conformeCount}</span>
                                <span className="q-pill q-nc">NC: {detailCounts.nonConformeCount}</span>
                                <span className="q-pill q-na">NA: {detailCounts.naCount}</span>
                                <span className="q-pill q-score">
                                    Conformidade: {activeDetailRecord.conformityPercent}%
                                </span>
                            </div>
                        </div>

                        <div className="quality-detail-categories">
                            {QUALITY_CHECKLIST_CATEGORIES.map((category) => {
                                const catNc = category.items.filter(
                                    (it) => activeDetailRecord.answers[it.id] === 'NC',
                                ).length
                                const catC = category.items.filter(
                                    (it) => activeDetailRecord.answers[it.id] === 'C',
                                ).length

                                return (
                                    <div key={category.id} className="quality-category-card quality-detail-category-card">
                                        <div className="quality-category-head quality-detail-category-head">
                                            <h3>{category.title}</h3>
                                            <span className={`quality-mini-cat ${catNc > 0 ? 'has-nc' : ''}`}>
                                                <strong>{catNc > 0 ? `${catNc} NC` : `${catC} C`}</strong>
                                            </span>
                                        </div>

                                        <div className="quality-detail-items-list">
                                            {category.items.map((item) => {
                                                const ans = activeDetailRecord.answers[item.id] ?? 'NA'
                                                const ansFullLabel =
                                                    ans === 'C'
                                                        ? 'C · Conforme'
                                                        : ans === 'NC'
                                                            ? 'NC · Não Conforme'
                                                            : 'NA · Não se Aplica'
                                                return (
                                                    <div
                                                        key={item.id}
                                                        className={`quality-detail-item-row ${
                                                            ans === 'NC' ? 'is-nc' : ans === 'C' ? 'is-c' : ''
                                                        }`}
                                                    >
                                                        <p className="quality-detail-item-label">{item.label}</p>
                                                        <span
                                                            className={`quality-ans-badge quality-detail-ans-badge ans-${ans.toLowerCase()}`}
                                                        >
                                                            {ansFullLabel}
                                                        </span>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </section>
                )
            })() : null}

            {/* ══════════════════════════════════════════════════
                NON-CONFORMITIES DETAIL PAGE (DEDICATED VIEW)
               ══════════════════════════════════════════════════ */}
            {view === 'nc-detail' && activeDetailRecord ? (() => {
                const detailPendingCount = getPendingReinspectionsCount(activeDetailRecord)
                const detailIsPending = isQualityReinspectionPending(activeDetailRecord)
                const totalNcs = activeDetailRecord.nonConformities.length
                const completedNcs = totalNcs - detailPendingCount

                return (
                    <section className="panel quality-detail-panel" aria-label="Registro de não conformidades da inspeção">
                        <div className="quality-detail-topbar">
                            <button
                                type="button"
                                className="ghost-btn quality-back-btn"
                                onClick={() => onNavigate('report')}
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                >
                                    <polyline points="15 18 9 12 15 6" />
                                </svg>
                                <span>Voltar para Auditorias</span>
                            </button>

                            <div className="quality-detail-topbar-actions">
                                <button
                                    type="button"
                                    className="ghost-btn quality-switch-page-btn is-primary"
                                    onClick={() => {
                                        onNavigate('checklist-detail')
                                        window.scrollTo({ top: 0, behavior: 'smooth' })
                                    }}
                                >
                                    <svg
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                    >
                                        <path d="M9 11l3 3L22 4" />
                                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                                    </svg>
                                    <span>Ver Checklist Completo</span>
                                </button>
                                {canEdit ? (
                                    <button
                                        type="button"
                                        className="ghost-btn"
                                        onClick={() => openEditModal(activeDetailRecord)}
                                    >
                                        Editar
                                    </button>
                                ) : null}
                            </div>
                        </div>

                        <div className="panel-header quality-detail-header">
                            <div className="quality-form-header-left">
                                <span className="icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                                        <line x1="12" y1="9" x2="12" y2="13" />
                                        <line x1="12" y1="17" x2="12.01" y2="17" />
                                    </svg>
                                </span>
                                <div>
                                    <h2>Não Conformidades · UH {activeDetailRecord.uh}</h2>
                                    <p className="quality-criteria-legend">
                                        {totalNcs === 0
                                            ? 'Nenhum apontamento registrado nesta auditoria'
                                            : `${totalNcs} registro${totalNcs > 1 ? 's' : ''} · ${detailPendingCount} pendente${detailPendingCount !== 1 ? 's' : ''} · ${completedNcs} OK`}
                                    </p>
                                </div>
                            </div>
                            <div className="record-top-badges">
                                <span className="quality-score-badge">
                                    {activeDetailRecord.conformityPercent}%
                                </span>
                                <span
                                    className={
                                        activeDetailRecord.status === 'Conforme'
                                            ? 'status-conforme'
                                            : 'status-retrabalho'
                                    }
                                >
                                    {activeDetailRecord.status}
                                </span>
                                {activeDetailRecord.status === 'Não Conforme' ? (
                                    <span
                                        className={
                                            detailIsPending
                                                ? 'rework-state-badge pending'
                                                : 'rework-state-badge done'
                                        }
                                    >
                                        {detailIsPending
                                            ? `Reinsp. Pendente (${Math.max(1, detailPendingCount)})`
                                            : 'Reinspeção OK'}
                                    </span>
                                ) : null}
                            </div>
                        </div>

                        <div className="quality-detail-summary">
                            <div className="quality-detail-info-grid">
                                <div className="quality-detail-info-item">
                                    <span>Inspetor(a)</span>
                                    <strong>{activeDetailRecord.inspector || 'Não informado'}</strong>
                                </div>
                                {activeDetailRecord.housekeeper ? (
                                    <div className="quality-detail-info-item">
                                        <span>Camareira</span>
                                        <strong>{activeDetailRecord.housekeeper}</strong>
                                    </div>
                                ) : null}
                                <div className="quality-detail-info-item">
                                    <span>Data e Hora</span>
                                    <strong>
                                        {formatDateBR(activeDetailRecord.date)} às {activeDetailRecord.time}
                                    </strong>
                                </div>
                                <div className="quality-detail-info-item">
                                    <span>Observação</span>
                                    <strong>{activeDetailRecord.note || 'Sem observação'}</strong>
                                </div>
                                {(() => {
                                    const closingNotes = activeDetailRecord.nonConformities
                                        .map((nc) => nc.reinspectionClosingNote?.trim())
                                        .filter((val): val is string => Boolean(val))
                                    if (closingNotes.length === 0) return null
                                    return (
                                        <div className="quality-detail-info-item">
                                            <span>Obs. de fechamento (reinspeção)</span>
                                            <strong>{closingNotes.join(' · ')}</strong>
                                        </div>
                                    )
                                })()}
                            </div>
                        </div>

                        {totalNcs === 0 ? (
                            <div className="empty-state quality-detail-nc-empty">
                                <span className="empty-state-icon quality-detail-ok-icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                        <polyline points="22 4 12 14.01 9 11.01" />
                                    </svg>
                                </span>
                                <p>
                                    <strong>Nenhuma não conformidade registrada</strong>
                                </p>
                                <p className="quality-detail-empty-sub">
                                    Esta auditoria da UH {activeDetailRecord.uh} não possui apontamentos de não conformidade.
                                </p>
                                <button
                                    type="button"
                                    className="ghost-btn"
                                    onClick={() => {
                                        onNavigate('checklist-detail')
                                        window.scrollTo({ top: 0, behavior: 'smooth' })
                                    }}
                                >
                                    Visualizar checklist completo
                                </button>
                            </div>
                        ) : (
                            <div className="quality-detail-nc-list" role="list">
                                {activeDetailRecord.nonConformities.map((nc, index) => {
                                    const linkedItem = nc.itemId ? QUALITY_ITEMS_BY_ID[nc.itemId] : null
                                    const isNcOk = nc.reinspectionStatus === 'OK'

                                    return (
                                        <article
                                            key={nc.id}
                                            className={`quality-detail-nc-card ${isNcOk ? 'is-ok' : 'is-pending'}`}
                                            role="listitem"
                                        >
                                            <div className="quality-detail-nc-main">
                                                <div className="quality-detail-nc-head">
                                                    <span className="quality-detail-nc-index">#{index + 1}</span>
                                                    <div className="quality-card-nc-flow">
                                                        <span className="quality-sector-pill">
                                                            Setor: {nc.sector}
                                                        </span>
                                                        <span className="quality-arrow" aria-hidden="true">
                                                            →
                                                        </span>
                                                        <span
                                                            className={`rework-state-badge ${
                                                                isNcOk ? 'done' : 'pending'
                                                            }`}
                                                        >
                                                            Reinspeção: {nc.reinspectionStatus}
                                                        </span>
                                                    </div>
                                                </div>

                                                {linkedItem ? (
                                                    <span className="quality-nc-linked-tag">
                                                        Item do checklist: {linkedItem.label}
                                                    </span>
                                                ) : null}

                                                <p className="quality-detail-nc-problem">{nc.problem}</p>

                                                {isNcOk && nc.reinspectedAt ? (
                                                    <small className="quality-nc-audit">
                                                        Reinspecionado OK em {formatDateTimeBR(nc.reinspectedAt)}
                                                        {nc.reinspectedByEmail
                                                            ? ` · ${nc.reinspectedByEmail}`
                                                            : ''}
                                                    </small>
                                                ) : null}

                                                {isNcOk && nc.reinspectionClosingNote ? (
                                                    <div className="reinspection-closing-note-box">
                                                        <strong>Obs. de fechamento:</strong>
                                                        <span>{nc.reinspectionClosingNote}</span>
                                                    </div>
                                                ) : null}
                                            </div>

                                            <div className="quality-detail-nc-action">
                                                {!isNcOk ? (
                                                    canMarkReinspectionDone ? (
                                                        <button
                                                            type="button"
                                                            className="card-btn highlight"
                                                            title="Marcar reinspeção como feita (OK)"
                                                            onClick={() =>
                                                                setClosingModal({
                                                                    mode: 'toggle-nc',
                                                                    record: activeDetailRecord,
                                                                    nc,
                                                                    note: nc.reinspectionClosingNote ?? '',
                                                                })
                                                            }
                                                            disabled={!activeDetailRecord.firestoreId}
                                                        >
                                                            Marcar reinspeção feita
                                                        </button>
                                                    ) : null
                                                ) : canReopenReinspection ? (
                                                    <button
                                                        type="button"
                                                        className="card-btn"
                                                        title="Reabrir pendência de reinspeção"
                                                        onClick={() =>
                                                            onToggleNonConformityStatus(
                                                                activeDetailRecord,
                                                                nc.id,
                                                                'Pendente',
                                                            )
                                                        }
                                                        disabled={!activeDetailRecord.firestoreId}
                                                    >
                                                        Reabrir
                                                    </button>
                                                ) : (
                                                    <span className="rework-state-badge done">
                                                        Reinspeção feita
                                                    </span>
                                                )}
                                            </div>
                                        </article>
                                    )
                                })}
                            </div>
                        )}
                    </section>
                )
            })() : null}

            {/* ══════════════════════════════════════════════════
                EDIT MODAL (FULL CHECKLIST + NÃO CONFORMIDADES)
               ══════════════════════════════════════════════════ */}
            {editingRecord && canEdit ? (
                <div
                    className="modal-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Editar inspeção da qualidade"
                >
                    <div className="modal-card quality-edit-modal zoom-in">
                        <div className="modal-header">
                            <h3>Editar inspeção da qualidade · UH {editingRecord.uh}</h3>
                            <button type="button" className="close-modal" onClick={closeEditModal}>
                                Fechar
                            </button>
                        </div>

                        <form onSubmit={handleEditSubmit} className="inspection-form">
                            <div className="audit-meta">
                                <p>
                                    <b>Criado em:</b> {formatDateTimeBR(editingRecord.createdAt)}
                                </p>
                                <p>
                                    <b>Criado por:</b> {editingRecord.createdByEmail || 'Não informado'}
                                </p>
                                <p>
                                    <b>Última atualização:</b> {formatDateTimeBR(editingRecord.updatedAt)}
                                </p>
                                <p>
                                    <b>Atualizado por:</b> {editingRecord.updatedByEmail || 'Não informado'}
                                </p>
                            </div>

                            <div className="quality-meta-grid">
                                <div className="quality-uh-field">
                                    <label htmlFor="quality-edit-uh-input">UH</label>
                                    <UhCombobox
                                        id="quality-edit-uh-input"
                                        value={editUh}
                                        rooms={rooms}
                                        onChange={setEditUh}
                                        required
                                    />
                                </div>

                                <label>
                                    Inspetor(a)
                                    <input
                                        type="text"
                                        value={editInspector}
                                        onChange={(event) => setEditInspector(event.target.value)}
                                        required
                                    />
                                </label>

                                <label>
                                    Data
                                    <input
                                        type="date"
                                        value={editDate}
                                        onChange={(event) => setEditDate(event.target.value)}
                                        required
                                    />
                                </label>

                                <label>
                                    {editingRecord.legacyPaperAudit ? 'Hora (manual)' : 'Hora (automática)'}
                                    {editingRecord.legacyPaperAudit ? (
                                        <input
                                            type="time"
                                            value={editTime}
                                            onChange={(event) => setEditTime(event.target.value)}
                                            required
                                        />
                                    ) : (
                                        <input
                                            type="text"
                                            className="quality-auto-time-input"
                                            value={editTime}
                                            readOnly
                                            tabIndex={-1}
                                            aria-label="Hora automática da inspeção"
                                        />
                                    )}
                                </label>
                            </div>

                            <div className="quality-checklist-groups compact">
                                {QUALITY_CHECKLIST_CATEGORIES.map((category) => (
                                    <div key={category.id} className="quality-category-card">
                                        <div className="quality-category-head">
                                            <h3>{category.title}</h3>
                                        </div>
                                        <div className="quality-items-list">
                                            {category.items.map((item) => {
                                                const currentAnswer = editAnswers[item.id]
                                                return (
                                                    <div
                                                        key={item.id}
                                                        className={`quality-item-row ${
                                                            currentAnswer === 'NC'
                                                                ? 'is-nc'
                                                                : currentAnswer === 'C'
                                                                    ? 'is-c'
                                                                    : ''
                                                        }`}
                                                    >
                                                        <p className="quality-item-label">{item.label}</p>
                                                        <div
                                                            className="quality-answer-group"
                                                            role="group"
                                                            aria-label={item.label}
                                                        >
                                                            {(['C', 'NC', 'NA'] as QualityAnswer[]).map((option) => (
                                                                <button
                                                                    key={option}
                                                                    type="button"
                                                                    aria-pressed={currentAnswer === option}
                                                                    title={
                                                                        currentAnswer === option
                                                                            ? `Desmarcar ${option}`
                                                                            : `Marcar ${option}`
                                                                    }
                                                                    className={`quality-ans-btn ans-${option.toLowerCase()} ${
                                                                        currentAnswer === option ? 'active' : ''
                                                                    }`}
                                                                    onClick={() =>
                                                                        handleEditSetAnswer(item.id, option)
                                                                    }
                                                                >
                                                                    {option}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="quality-nc-section">
                                <div className="quality-nc-section-head">
                                    <div>
                                        <h3>Registro de NÃO Conformidades</h3>
                                        <p>Problema Identificado → Setor Acionado → Status Reinspeção</p>
                                    </div>
                                    <button
                                        type="button"
                                        className="ghost-btn quality-add-nc-btn"
                                        onClick={() =>
                                            setEditNonConformities((prev) => [
                                                ...prev,
                                                {
                                                    id: createNcId(),
                                                    problem: '',
                                                    sector: 'Governança',
                                                    reinspectionStatus: 'Pendente',
                                                },
                                            ])
                                        }
                                    >
                                        + Adicionar NC
                                    </button>
                                </div>

                                {editNonConformities.length === 0 ? (
                                    <p className="quality-nc-empty">Nenhuma não conformidade registrada.</p>
                                ) : (
                                    <div className="quality-nc-list">
                                        {editNonConformities.map((nc, index) => (
                                            <div key={nc.id} className="quality-nc-row">
                                                <div className="quality-nc-fields">
                                                    <label className="quality-nc-problem-field">
                                                        Problema #{index + 1}
                                                        <input
                                                            type="text"
                                                            value={nc.problem}
                                                            onChange={(event) =>
                                                                setEditNonConformities((prev) =>
                                                                    prev.map((row) =>
                                                                        row.id === nc.id
                                                                            ? { ...row, problem: event.target.value }
                                                                            : row,
                                                                    ),
                                                                )
                                                            }
                                                            required
                                                        />
                                                    </label>

                                                    <label className="quality-nc-sector-field">
                                                        Setor Acionado
                                                        <select
                                                            value={nc.sector}
                                                            onChange={(event) =>
                                                                setEditNonConformities((prev) =>
                                                                    prev.map((row) =>
                                                                        row.id === nc.id
                                                                            ? {
                                                                                  ...row,
                                                                                  sector: event.target
                                                                                      .value as QualitySector,
                                                                              }
                                                                            : row,
                                                                    ),
                                                                )
                                                            }
                                                        >
                                                            {QUALITY_SECTORS.map((sector) => (
                                                                <option key={sector} value={sector}>
                                                                    {sector}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </label>

                                                    <div className="quality-nc-reinspection-field">
                                                        <span className="quality-nc-field-label">Reinspeção</span>
                                                        <div className="quality-reinspection-toggle">
                                                            <button
                                                                type="button"
                                                                className={`quality-reinsp-btn pending ${
                                                                    nc.reinspectionStatus === 'Pendente' ? 'active' : ''
                                                                }`}
                                                                onClick={() =>
                                                                    setEditNonConformities((prev) =>
                                                                        prev.map((row) =>
                                                                            row.id === nc.id
                                                                                ? {
                                                                                      ...row,
                                                                                      reinspectionStatus: 'Pendente',
                                                                                  }
                                                                                : row,
                                                                        ),
                                                                    )
                                                                }
                                                            >
                                                                Pendente
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={`quality-reinsp-btn ok ${
                                                                    nc.reinspectionStatus === 'OK' ? 'active' : ''
                                                                }`}
                                                                onClick={() =>
                                                                    setEditNonConformities((prev) =>
                                                                        prev.map((row) =>
                                                                            row.id === nc.id
                                                                                ? { ...row, reinspectionStatus: 'OK' }
                                                                                : row,
                                                                        ),
                                                                    )
                                                                }
                                                            >
                                                                OK
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        className="quality-nc-remove-btn"
                                                        onClick={() =>
                                                            setEditNonConformities((prev) =>
                                                                prev.filter((row) => row.id !== nc.id),
                                                            )
                                                        }
                                                        aria-label="Remover não conformidade"
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                                {nc.reinspectionStatus === 'OK' &&
                                                editingRecord.nonConformities.some(
                                                    (orig) =>
                                                        orig.id === nc.id &&
                                                        orig.reinspectionStatus === 'OK',
                                                ) ? (
                                                    <label className="quality-nc-closing-field">
                                                        Obs. de fechamento da reinspeção
                                                        <input
                                                            type="text"
                                                            value={nc.reinspectionClosingNote ?? ''}
                                                            onChange={(event) =>
                                                                setEditNonConformities((prev) =>
                                                                    prev.map((row) =>
                                                                        row.id === nc.id
                                                                            ? {
                                                                                  ...row,
                                                                                  reinspectionClosingNote:
                                                                                      event.target.value,
                                                                              }
                                                                            : row,
                                                                    ),
                                                                )
                                                            }
                                                            placeholder="Descreva a observação de fechamento..."
                                                        />
                                                    </label>
                                                ) : null}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="quality-live-summary">
                                <div className="quality-live-metrics">
                                    <span className="q-pill q-c">C: {editSummary.conformeCount}</span>
                                    <span className="q-pill q-nc">NC: {editSummary.nonConformeCount}</span>
                                    <span className="q-pill q-na">NA: {editSummary.naCount}</span>
                                    <span className="q-pill q-score">
                                        Conformidade: {editSummary.conformityPercent}%
                                    </span>
                                </div>
                                <span
                                    className={
                                        editSummary.status === 'Conforme'
                                            ? 'status-conforme'
                                            : 'status-retrabalho'
                                    }
                                >
                                    {editSummary.status}
                                </span>
                            </div>

                            <label>
                                Observações gerais
                                <textarea
                                    value={editNote}
                                    onChange={(event) => setEditNote(event.target.value)}
                                    rows={3}
                                />
                            </label>

                            <button
                                type="submit"
                                className={isSavingEdit ? 'save-btn is-saving' : 'save-btn'}
                                disabled={isSavingEdit}
                            >
                                {isSavingEdit ? 'Atualizando...' : 'Salvar alterações'}
                            </button>
                        </form>
                    </div>
                </div>
            ) : null}

            {closingModal ? (
                <ReinspectionClosingModal
                    isOpen={true}
                    moduleLabel="Qualidade"
                    uh={
                        closingModal.mode === 'toggle-nc'
                            ? closingModal.record.uh
                            : closingModal.mode === 'edit-save'
                                ? closingModal.updates.uh
                                : closingModal.payload.uh
                    }
                    items={
                        closingModal.mode === 'toggle-nc'
                            ? [
                                  {
                                      id: closingModal.nc.id,
                                      label: closingModal.nc.problem,
                                      meta: `Setor: ${closingModal.nc.sector}`,
                                  },
                              ]
                            : closingModal.closedItems
                    }
                    value={closingModal.note}
                    isSaving={isSavingClosing || isSavingEdit || isSavingNew}
                    confirmLabel="Salvar fechamento"
                    cancelLabel={closingModal.mode === 'toggle-nc' ? 'Cancelar' : 'Voltar'}
                    onChange={(nextValue) =>
                        setClosingModal((prev) => (prev ? { ...prev, note: nextValue } : null))
                    }
                    onConfirm={handleConfirmClosingModal}
                    onCancel={() => setClosingModal(null)}
                />
            ) : null}
        </>
    )
}
