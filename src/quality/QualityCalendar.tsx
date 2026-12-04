import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
    type QualityInspectionRecord,
    type QualityScheduleRecord,
} from './qualityChecklist'

type NoticeType = 'sucesso' | 'aviso' | 'info'
type DayListFilter = 'all' | 'pending' | 'done'

interface QualityCalendarProps {
    selectedHotel: 'praia' | 'express'
    rooms: string[]
    records: QualityInspectionRecord[]
    schedules: QualityScheduleRecord[]
    isSaving: boolean
    onSaveSchedule: (date: string, uhs: string[]) => Promise<boolean>
    onNotify: (message: string, type?: NoticeType) => void
    formatDateBR: (date: string) => string
    getNowValues: () => { date: string; month: string; time: string }
}

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const toTwoDigits = (value: number) => value.toString().padStart(2, '0')

const buildDateStr = (year: number, monthIndex: number, day: number) =>
    `${year}-${toTwoDigits(monthIndex + 1)}-${toTwoDigits(day)}`

const parseDateParts = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number)
    if (!y || !m || !d) return null
    return { year: y, monthIndex: m - 1, day: d }
}

const normalizeUh = (raw: string) => raw.trim().replace(/^uh\s*/i, '').trim()

const sortUhs = (uhs: string[]) =>
    [...uhs].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

const getFloorKey = (room: string) => {
    const num = Number.parseInt(room, 10)
    if (Number.isNaN(num) || num < 100) return 'Outros'
    return `${Math.floor(num / 100)}º`
}

const formatLongDatePT = (dateStr: string) => {
    const parts = parseDateParts(dateStr)
    if (!parts) return dateStr
    const dateObj = new Date(parts.year, parts.monthIndex, parts.day)
    const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(dateObj)
    const capitalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1)
    return `${capitalizedWeekday}, ${toTwoDigits(parts.day)}/${toTwoDigits(parts.monthIndex + 1)}/${parts.year}`
}

export function QualityCalendar({
    selectedHotel,
    rooms,
    records,
    schedules,
    isSaving,
    onSaveSchedule,
    onNotify,
    formatDateBR,
    getNowValues,
}: QualityCalendarProps) {
    const todayStr = getNowValues().date

    const [selectedDate, setSelectedDate] = useState<string>(todayStr)
    const [displayMonth, setDisplayMonth] = useState<Date>(() => {
        const parts = parseDateParts(todayStr)
        return parts ? new Date(parts.year, parts.monthIndex, 1) : new Date()
    })

    const [isPickerOpen, setIsPickerOpen] = useState(false)
    const [draftUhs, setDraftUhs] = useState<string[]>([])
    const [pickerFloor, setPickerFloor] = useState<string>('Todos')
    const [pickerSearch, setPickerSearch] = useState('')
    const [quickAddInput, setQuickAddInput] = useState('')
    const [dayListFilter, setDayListFilter] = useState<DayListFilter>('all')

    // Reset picker when switching hotel or selected date
    useEffect(() => {
        setIsPickerOpen(false)
        setPickerSearch('')
        setPickerFloor('Todos')
        setDayListFilter('all')
    }, [selectedDate, selectedHotel])

    const roomsSet = useMemo(() => new Set(rooms.map((r) => normalizeUh(r))), [rooms])

    const floors = useMemo(() => {
        const floorSet = new Set<string>()
        rooms.forEach((room) => floorSet.add(getFloorKey(room)))
        return ['Todos', ...Array.from(floorSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))]
    }, [rooms])

    // Map date -> scheduled UHs
    const schedulesByDate = useMemo(() => {
        const map = new Map<string, QualityScheduleRecord>()
        schedules.forEach((schedule) => {
            map.set(schedule.date, schedule)
        })
        return map
    }, [schedules])

    // Map date -> Map<normalizedUh, QualityInspectionRecord[]>
    const inspectionsByDateAndUh = useMemo(() => {
        const dateMap = new Map<string, Map<string, QualityInspectionRecord[]>>()
        records.forEach((record) => {
            const uhKey = normalizeUh(record.uh)
            if (!dateMap.has(record.date)) {
                dateMap.set(record.date, new Map())
            }
            const uhMap = dateMap.get(record.date)!
            const list = uhMap.get(uhKey) ?? []
            list.push(record)
            uhMap.set(uhKey, list)
        })
        return dateMap
    }, [records])

    const displayYear = displayMonth.getFullYear()
    const displayMonthIndex = displayMonth.getMonth()
    const displayMonthKey = `${displayYear}-${toTwoDigits(displayMonthIndex + 1)}`

    const displayMonthLabel = useMemo(() => {
        const formatted = new Intl.DateTimeFormat('pt-BR', {
            month: 'long',
            year: 'numeric',
        }).format(displayMonth)
        return formatted.charAt(0).toUpperCase() + formatted.slice(1)
    }, [displayMonth])

    // Monthly KPI stats
    const monthStats = useMemo(() => {
        let totalPlanned = 0
        let totalDone = 0
        let overduePending = 0
        let plannedDays = 0

        schedules.forEach((schedule) => {
            if (schedule.month !== displayMonthKey || schedule.uhs.length === 0) return
            plannedDays += 1
            const dayInspections = inspectionsByDateAndUh.get(schedule.date)
            schedule.uhs.forEach((uh) => {
                totalPlanned += 1
                const done = Boolean(dayInspections?.get(normalizeUh(uh))?.length)
                if (done) {
                    totalDone += 1
                } else if (schedule.date < todayStr) {
                    overduePending += 1
                }
            })
        })

        const totalPending = totalPlanned - totalDone
        const completionPercent = totalPlanned > 0 ? Math.round((totalDone / totalPlanned) * 100) : 0

        const todaySchedule = schedulesByDate.get(todayStr)
        const todayPlanned = todaySchedule?.uhs.length ?? 0
        const todayInspections = inspectionsByDateAndUh.get(todayStr)
        const todayDone = todaySchedule
            ? todaySchedule.uhs.filter((uh) => Boolean(todayInspections?.get(normalizeUh(uh))?.length)).length
            : 0

        return {
            totalPlanned,
            totalDone,
            totalPending,
            overduePending,
            plannedDays,
            completionPercent,
            todayPlanned,
            todayDone,
            todayPending: todayPlanned - todayDone,
        }
    }, [schedules, displayMonthKey, inspectionsByDateAndUh, todayStr, schedulesByDate])

    // Calendar grid cells (full weeks Sun..Sat)
    const calendarCells = useMemo(() => {
        const firstDayWeekday = new Date(displayYear, displayMonthIndex, 1).getDay()
        const totalDaysInMonth = new Date(displayYear, displayMonthIndex + 1, 0).getDate()

        const prevYear = displayMonthIndex === 0 ? displayYear - 1 : displayYear
        const prevMonthIndex = displayMonthIndex === 0 ? 11 : displayMonthIndex - 1
        const totalDaysPrevMonth = new Date(prevYear, prevMonthIndex + 1, 0).getDate()

        const nextYear = displayMonthIndex === 11 ? displayYear + 1 : displayYear
        const nextMonthIndex = displayMonthIndex === 11 ? 0 : displayMonthIndex + 1

        const cells: Array<{
            dateStr: string
            dayNumber: number
            isCurrentMonth: boolean
            isToday: boolean
            isPast: boolean
            uhs: string[]
            doneCount: number
            pendingCount: number
        }> = []

        const pushCell = (year: number, monthIdx: number, dayNum: number, isCurrentMonth: boolean) => {
            const dateStr = buildDateStr(year, monthIdx, dayNum)
            const schedule = schedulesByDate.get(dateStr)
            const uhs = schedule?.uhs ?? []
            const dayInspections = inspectionsByDateAndUh.get(dateStr)
            const doneCount = uhs.filter((uh) => Boolean(dayInspections?.get(normalizeUh(uh))?.length)).length
            cells.push({
                dateStr,
                dayNumber: dayNum,
                isCurrentMonth,
                isToday: dateStr === todayStr,
                isPast: dateStr < todayStr,
                uhs,
                doneCount,
                pendingCount: uhs.length - doneCount,
            })
        }

        for (let i = firstDayWeekday - 1; i >= 0; i -= 1) {
            pushCell(prevYear, prevMonthIndex, totalDaysPrevMonth - i, false)
        }

        for (let day = 1; day <= totalDaysInMonth; day += 1) {
            pushCell(displayYear, displayMonthIndex, day, true)
        }

        const remainder = cells.length % 7
        const trailingDays = remainder === 0 ? 0 : 7 - remainder
        for (let day = 1; day <= trailingDays; day += 1) {
            pushCell(nextYear, nextMonthIndex, day, false)
        }

        return cells
    }, [displayYear, displayMonthIndex, schedulesByDate, inspectionsByDateAndUh, todayStr])

    // Selected day data
    const selectedSchedule = schedulesByDate.get(selectedDate)
    const selectedUhs = useMemo(() => selectedSchedule?.uhs ?? [], [selectedSchedule])
    const selectedDayInspections = inspectionsByDateAndUh.get(selectedDate)

    const scheduledItems = useMemo(() => {
        return selectedUhs.map((uh) => {
            const matching = selectedDayInspections?.get(normalizeUh(uh)) ?? []
            const latest = matching[0] ?? null
            return {
                uh,
                isDone: matching.length > 0,
                latestRecord: latest,
                auditCount: matching.length,
            }
        })
    }, [selectedUhs, selectedDayInspections])

    const selectedDayDoneCount = useMemo(
        () => scheduledItems.filter((item) => item.isDone).length,
        [scheduledItems],
    )
    const selectedDayPendingCount = scheduledItems.length - selectedDayDoneCount
    const selectedDayPercent =
        scheduledItems.length > 0 ? Math.round((selectedDayDoneCount / scheduledItems.length) * 100) : 0

    const filteredScheduledItems = useMemo(() => {
        if (dayListFilter === 'pending') return scheduledItems.filter((i) => !i.isDone)
        if (dayListFilter === 'done') return scheduledItems.filter((i) => i.isDone)
        return scheduledItems
    }, [scheduledItems, dayListFilter])

    // Extra inspections done on selectedDate that were not in the scheduled list
    const unscheduledDoneRecords = useMemo(() => {
        if (!selectedDayInspections) return []
        const scheduledSet = new Set(selectedUhs.map((u) => normalizeUh(u)))
        const extras: QualityInspectionRecord[] = []
        selectedDayInspections.forEach((recs, uhKey) => {
            if (!scheduledSet.has(uhKey) && recs.length > 0) {
                extras.push(recs[0])
            }
        })
        return extras.sort((a, b) => a.uh.localeCompare(b.uh, undefined, { numeric: true }))
    }, [selectedDayInspections, selectedUhs])

    // Filtered rooms for the visual picker
    const pickerRooms = useMemo(() => {
        const q = normalizeUh(pickerSearch).toLowerCase()
        return rooms.filter((room) => {
            if (pickerFloor !== 'Todos' && getFloorKey(room) !== pickerFloor) return false
            if (q && !room.toLowerCase().includes(q)) return false
            return true
        })
    }, [rooms, pickerFloor, pickerSearch])

    const draftSet = useMemo(() => new Set(draftUhs), [draftUhs])

    const handlePrevMonth = () => {
        setDisplayMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
    }

    const handleNextMonth = () => {
        setDisplayMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
    }

    const handleGoToday = () => {
        const parts = parseDateParts(todayStr)
        if (parts) {
            setDisplayMonth(new Date(parts.year, parts.monthIndex, 1))
        }
        setSelectedDate(todayStr)
    }

    const handleSelectCell = (dateStr: string, isCurrentMonth: boolean) => {
        setSelectedDate(dateStr)
        if (!isCurrentMonth) {
            const parts = parseDateParts(dateStr)
            if (parts) {
                setDisplayMonth(new Date(parts.year, parts.monthIndex, 1))
            }
        }
    }

    const openPicker = () => {
        setDraftUhs([...selectedUhs])
        setPickerFloor('Todos')
        setPickerSearch('')
        setIsPickerOpen(true)
    }

    const toggleDraftUh = (room: string) => {
        setDraftUhs((prev) => {
            if (prev.includes(room)) {
                return prev.filter((item) => item !== room)
            }
            return sortUhs([...prev, room])
        })
    }

    const handleToggleFloorAll = () => {
        const allVisibleSelected =
            pickerRooms.length > 0 && pickerRooms.every((room) => draftSet.has(room))
        if (allVisibleSelected) {
            const visibleSet = new Set(pickerRooms)
            setDraftUhs((prev) => prev.filter((room) => !visibleSet.has(room)))
        } else {
            const merged = new Set([...draftUhs, ...pickerRooms])
            setDraftUhs(sortUhs(Array.from(merged)))
        }
    }

    const handleSavePicker = async () => {
        const ok = await onSaveSchedule(selectedDate, draftUhs)
        if (ok) {
            setIsPickerOpen(false)
        }
    }

    const handleQuickAdd = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const tokens = quickAddInput
            .split(/[\s,;]+/)
            .map((part) => normalizeUh(part))
            .filter(Boolean)

        if (tokens.length === 0) {
            onNotify('Informe pelo menos uma UH para programar.', 'aviso')
            return
        }

        const invalid: string[] = []
        const validToAdd: string[] = []

        tokens.forEach((token) => {
            if (roomsSet.size > 0 && !roomsSet.has(token)) {
                invalid.push(token)
            } else {
                validToAdd.push(token)
            }
        })

        if (invalid.length > 0 && validToAdd.length === 0) {
            onNotify(`UH(s) não encontrada(s) nesta unidade: ${invalid.join(', ')}.`, 'aviso')
            return
        }

        const merged = sortUhs(Array.from(new Set([...selectedUhs, ...validToAdd])))
        if (merged.length === selectedUhs.length) {
            onNotify('A(s) UH(s) informada(s) já estão programadas neste dia.', 'info')
            setQuickAddInput('')
            return
        }

        const ok = await onSaveSchedule(selectedDate, merged)
        if (ok) {
            setQuickAddInput('')
            if (invalid.length > 0) {
                onNotify(`Ignoradas (não pertencem à unidade): ${invalid.join(', ')}.`, 'aviso')
            }
        }
    }

    const handleRemoveUh = async (uhToRemove: string) => {
        const nextUhs = selectedUhs.filter((item) => item !== uhToRemove)
        await onSaveSchedule(selectedDate, nextUhs)
    }

    const handleClearDay = async () => {
        if (selectedUhs.length === 0) return
        const ok = await onSaveSchedule(selectedDate, [])
        if (ok) {
            setIsPickerOpen(false)
        }
    }

    const selectedDateTag =
        selectedDate === todayStr
            ? { label: 'Hoje', className: 'is-today' }
            : selectedDate < todayStr
              ? { label: 'Passado', className: 'is-past' }
              : { label: 'Futuro', className: 'is-future' }

    const allVisibleSelected =
        pickerRooms.length > 0 && pickerRooms.every((room) => draftSet.has(room))

    return (
        <>
            <section className="stats-row" aria-label="Resumo do calendário de vistorias">
                <div className="stat-card">
                    <span className="stat-label">Programadas no mês</span>
                    <strong className="stat-value">{monthStats.totalPlanned}</strong>
                    <span className="stat-foot">
                        {monthStats.plannedDays === 1
                            ? '1 dia com programação'
                            : `${monthStats.plannedDays} dias com programação`}
                    </span>
                </div>

                <div className="stat-card">
                    <span className="stat-label">Concluídas no mês</span>
                    <strong className="stat-value">{monthStats.totalDone}</strong>
                    <div className="progress-bar-container">
                        <div
                            className="progress-fill"
                            style={{ width: `${monthStats.completionPercent}%` }}
                        />
                    </div>
                    <span className="stat-foot">
                        {monthStats.completionPercent}% das UHs programadas
                    </span>
                </div>

                <div className={`stat-card ${monthStats.overduePending > 0 ? 'warning' : ''}`}>
                    <span className="stat-label">Pendentes no mês</span>
                    <strong className="stat-value">{monthStats.totalPending}</strong>
                    <span className="stat-foot">
                        {monthStats.overduePending > 0
                            ? `${monthStats.overduePending} em dias anteriores`
                            : 'Nenhuma atrasada'}
                    </span>
                </div>

                <button
                    type="button"
                    className={`stat-card interactive ${selectedDate === todayStr ? 'active' : ''}`}
                    onClick={handleGoToday}
                >
                    <span className="stat-label">Hoje ({formatDateBR(todayStr)})</span>
                    <strong className="stat-value">
                        {monthStats.todayDone}/{monthStats.todayPlanned}
                    </strong>
                    <span className="stat-foot">
                        {monthStats.todayPlanned === 0
                            ? 'Nenhuma UH programada →'
                            : monthStats.todayPending === 0
                              ? 'Todas vistoriadas!'
                              : `${monthStats.todayPending} pendente(s) hoje`}
                    </span>
                </button>
            </section>

            <section className="qcal-layout" aria-label="Calendário de vistorias da qualidade">
                {/* Calendar Monthly Grid */}
                <article className="panel qcal-grid-card">
                    <div className="qcal-header">
                        <div className="qcal-header-title">
                            <h2>{displayMonthLabel}</h2>
                            <span className="qcal-header-hint">
                                Selecione um dia para definir ou acompanhar as UHs
                            </span>
                        </div>
                        <div className="qcal-nav-controls">
                            <button
                                type="button"
                                className="ghost-btn qcal-today-btn"
                                onClick={handleGoToday}
                            >
                                Hoje
                            </button>
                            <button
                                type="button"
                                className="qcal-icon-btn"
                                onClick={handlePrevMonth}
                                aria-label="Mês anterior"
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="15 18 9 12 15 6" />
                                </svg>
                            </button>
                            <button
                                type="button"
                                className="qcal-icon-btn"
                                onClick={handleNextMonth}
                                aria-label="Próximo mês"
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="9 18 15 12 9 6" />
                                </svg>
                            </button>
                        </div>
                    </div>

                    <div className="qcal-weekdays" aria-hidden="true">
                        {WEEKDAY_LABELS.map((day) => (
                            <span key={day}>{day}</span>
                        ))}
                    </div>

                    <div className="qcal-days-grid" role="grid" aria-label={`Dias de ${displayMonthLabel}`}>
                        {calendarCells.map((cell) => {
                            const hasSchedule = cell.uhs.length > 0
                            const allDone = hasSchedule && cell.pendingCount === 0
                            const hasOverdue = hasSchedule && cell.isPast && cell.pendingCount > 0
                            const isSelected = cell.dateStr === selectedDate

                            const cellClasses = [
                                'qcal-day-cell',
                                !cell.isCurrentMonth ? 'outside-month' : '',
                                cell.isToday ? 'is-today' : '',
                                isSelected ? 'is-selected' : '',
                                allDone ? 'is-all-done' : '',
                                hasOverdue ? 'is-overdue' : '',
                                hasSchedule && !allDone && !hasOverdue ? 'has-planned' : '',
                            ]
                                .filter(Boolean)
                                .join(' ')

                            return (
                                <button
                                    key={cell.dateStr}
                                    type="button"
                                    className={cellClasses}
                                    onClick={() => handleSelectCell(cell.dateStr, cell.isCurrentMonth)}
                                    aria-pressed={isSelected}
                                    aria-label={`${formatDateBR(cell.dateStr)}: ${
                                        hasSchedule
                                            ? `${cell.doneCount} de ${cell.uhs.length} UHs vistoriadas`
                                            : 'sem UHs programadas'
                                    }`}
                                >
                                    <div className="qcal-day-top">
                                        <span className="qcal-day-num">{cell.dayNumber}</span>
                                        {hasSchedule ? (
                                            <span
                                                className={`qcal-day-ratio ${
                                                    allDone ? 'done' : hasOverdue ? 'overdue' : 'pending'
                                                }`}
                                            >
                                                {cell.doneCount}/{cell.uhs.length}
                                            </span>
                                        ) : null}
                                    </div>

                                    {hasSchedule ? (
                                        <div className="qcal-day-chips" aria-hidden="true">
                                            {cell.uhs.slice(0, 3).map((uh) => {
                                                const uhDone = Boolean(
                                                    inspectionsByDateAndUh
                                                        .get(cell.dateStr)
                                                        ?.get(normalizeUh(uh))?.length,
                                                )
                                                return (
                                                    <span
                                                        key={uh}
                                                        className={`qcal-mini-chip ${uhDone ? 'done' : ''}`}
                                                    >
                                                        {uh}
                                                    </span>
                                                )
                                            })}
                                            {cell.uhs.length > 3 ? (
                                                <span className="qcal-mini-more">
                                                    +{cell.uhs.length - 3}
                                                </span>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </button>
                            )
                        })}
                    </div>

                    <div className="qcal-legend">
                        <span className="qcal-legend-item">
                            <span className="qcal-legend-dot done" /> Todas vistoriadas
                        </span>
                        <span className="qcal-legend-item">
                            <span className="qcal-legend-dot pending" /> Programadas / em andamento
                        </span>
                        <span className="qcal-legend-item">
                            <span className="qcal-legend-dot overdue" /> Dia anterior com pendência
                        </span>
                    </div>
                </article>

                {/* Selected Day Panel */}
                <aside className="panel qcal-day-panel" aria-label="Programação do dia selecionado">
                    <div className="qcal-day-panel-head">
                        <div>
                            <div className="qcal-day-panel-badges">
                                <span className={`qcal-date-pill ${selectedDateTag.className}`}>
                                    {selectedDateTag.label}
                                </span>
                                {selectedUhs.length > 0 ? (
                                    <span className="qcal-count-pill">
                                        {selectedDayDoneCount}/{selectedUhs.length} concluída(s)
                                    </span>
                                ) : null}
                            </div>
                            <h3>{formatLongDatePT(selectedDate)}</h3>
                        </div>

                        {!isPickerOpen ? (
                            <button
                                type="button"
                                className="save-btn qcal-select-btn"
                                onClick={openPicker}
                                disabled={isSaving}
                            >
                                {selectedUhs.length > 0 ? 'Editar UHs' : 'Selecionar UHs'}
                            </button>
                        ) : null}
                    </div>

                    {selectedUhs.length > 0 && !isPickerOpen ? (
                        <div className="qcal-day-progress">
                            <div className="qcal-day-progress-text">
                                <span>Progresso das vistorias</span>
                                <strong>{selectedDayPercent}%</strong>
                            </div>
                            <div className="progress-bar-container">
                                <div
                                    className="progress-fill"
                                    style={{ width: `${selectedDayPercent}%` }}
                                />
                            </div>
                        </div>
                    ) : null}

                    {/* Visual Multi-Select Room Picker */}
                    {isPickerOpen ? (
                        <div className="qcal-picker-box">
                            <div className="qcal-picker-head">
                                <strong>Escolha as UHs para {formatDateBR(selectedDate)}</strong>
                                <span>{draftUhs.length} selecionada(s)</span>
                            </div>

                            <div className="qcal-picker-controls">
                                <input
                                    type="search"
                                    className="qcal-picker-search"
                                    value={pickerSearch}
                                    onChange={(e) => setPickerSearch(e.target.value)}
                                    placeholder="Buscar número da UH..."
                                    aria-label="Buscar UH"
                                />
                                <button
                                    type="button"
                                    className="ghost-btn qcal-picker-toggle-all"
                                    onClick={handleToggleFloorAll}
                                    disabled={pickerRooms.length === 0}
                                >
                                    {allVisibleSelected ? 'Desmarcar visíveis' : 'Marcar visíveis'}
                                </button>
                            </div>

                            <div className="qcal-floor-pills" role="tablist" aria-label="Filtrar por andar">
                                {floors.map((floor) => (
                                    <button
                                        key={floor}
                                        type="button"
                                        role="tab"
                                        aria-selected={pickerFloor === floor}
                                        className={`qcal-floor-pill ${pickerFloor === floor ? 'active' : ''}`}
                                        onClick={() => setPickerFloor(floor)}
                                    >
                                        {floor === 'Todos' ? 'Todos' : `${floor} andar`}
                                    </button>
                                ))}
                            </div>

                            <div className="qcal-rooms-grid">
                                {pickerRooms.length === 0 ? (
                                    <p className="qcal-picker-empty">Nenhuma UH encontrada para o filtro.</p>
                                ) : (
                                    pickerRooms.map((room) => {
                                        const isChecked = draftSet.has(room)
                                        const alreadyAudited = Boolean(
                                            selectedDayInspections?.get(normalizeUh(room))?.length,
                                        )
                                        return (
                                            <button
                                                key={room}
                                                type="button"
                                                className={`qcal-room-chip ${isChecked ? 'selected' : ''} ${
                                                    alreadyAudited ? 'audited' : ''
                                                }`}
                                                onClick={() => toggleDraftUh(room)}
                                                aria-pressed={isChecked}
                                                title={
                                                    alreadyAudited
                                                        ? `UH ${room} — já vistoriada neste dia`
                                                        : `UH ${room}`
                                                }
                                            >
                                                <span>{room}</span>
                                                {alreadyAudited ? (
                                                    <span className="qcal-room-done-dot" aria-hidden="true" />
                                                ) : null}
                                            </button>
                                        )
                                    })
                                )}
                            </div>

                            <div className="qcal-picker-footer">
                                <button
                                    type="button"
                                    className="ghost-btn"
                                    onClick={() => setDraftUhs([])}
                                    disabled={draftUhs.length === 0 || isSaving}
                                >
                                    Limpar
                                </button>
                                <div className="qcal-picker-footer-right">
                                    <button
                                        type="button"
                                        className="ghost-btn"
                                        onClick={() => setIsPickerOpen(false)}
                                        disabled={isSaving}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="button"
                                        className={`save-btn ${isSaving ? 'is-saving' : ''}`}
                                        onClick={handleSavePicker}
                                        disabled={isSaving}
                                    >
                                        {isSaving ? 'Salvando...' : 'Salvar programação'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Quick Add Form */}
                            <form className="qcal-quick-add" onSubmit={handleQuickAdd}>
                                <input
                                    type="text"
                                    value={quickAddInput}
                                    onChange={(e) => setQuickAddInput(e.target.value)}
                                    placeholder="Adicionar UH rápida (ex: 101, 205, 310)"
                                    aria-label="Adicionar UHs rapidamente"
                                    disabled={isSaving}
                                />
                                <button
                                    type="submit"
                                    className="ghost-btn qcal-quick-add-btn"
                                    disabled={isSaving || !quickAddInput.trim()}
                                >
                                    + Adicionar
                                </button>
                            </form>

                            {/* Filter Pills when day has UHs */}
                            {selectedUhs.length > 0 ? (
                                <div className="qcal-day-filters">
                                    <div className="qcal-day-filter-pills">
                                        <button
                                            type="button"
                                            className={dayListFilter === 'all' ? 'active' : ''}
                                            onClick={() => setDayListFilter('all')}
                                        >
                                            Todas ({scheduledItems.length})
                                        </button>
                                        <button
                                            type="button"
                                            className={dayListFilter === 'pending' ? 'active' : ''}
                                            onClick={() => setDayListFilter('pending')}
                                        >
                                            Pendentes ({selectedDayPendingCount})
                                        </button>
                                        <button
                                            type="button"
                                            className={dayListFilter === 'done' ? 'active' : ''}
                                            onClick={() => setDayListFilter('done')}
                                        >
                                            Concluídas ({selectedDayDoneCount})
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        className="qcal-clear-day-btn"
                                        onClick={handleClearDay}
                                        disabled={isSaving}
                                        title="Remover todas as UHs deste dia"
                                    >
                                        Limpar dia
                                    </button>
                                </div>
                            ) : null}

                            {/* Scheduled UH List */}
                            <div className="qcal-uh-list">
                                {selectedUhs.length === 0 ? (
                                    <div className="qcal-empty-day">
                                        <div className="qcal-empty-icon" aria-hidden="true">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <rect x="3" y="4" width="18" height="18" rx="3" />
                                                <line x1="16" y1="2" x2="16" y2="6" />
                                                <line x1="8" y1="2" x2="8" y2="6" />
                                                <line x1="3" y1="10" x2="21" y2="10" />
                                            </svg>
                                        </div>
                                        <p>Nenhuma UH programada para este dia.</p>
                                        <span>
                                            Clique em <strong>Selecionar UHs</strong> ou digite os números acima. As UHs serão marcadas como concluídas automaticamente assim que o checklist for registrado.
                                        </span>
                                    </div>
                                ) : filteredScheduledItems.length === 0 ? (
                                    <p className="empty-state">
                                        {dayListFilter === 'pending'
                                            ? 'Todas as UHs programadas neste dia já foram vistoriadas!'
                                            : 'Nenhuma UH concluída ainda neste dia.'}
                                    </p>
                                ) : (
                                    filteredScheduledItems.map(({ uh, isDone, latestRecord }) => (
                                        <div
                                            key={uh}
                                            className={`qcal-uh-item ${isDone ? 'done' : selectedDate < todayStr ? 'overdue' : 'pending'}`}
                                        >
                                            <div className="qcal-uh-item-main">
                                                <span className={`qcal-uh-check ${isDone ? 'done' : ''}`} aria-hidden="true">
                                                    {isDone ? (
                                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                                                            <polyline points="20 6 9 17 4 12" />
                                                        </svg>
                                                    ) : (
                                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                            <circle cx="12" cy="12" r="9" />
                                                            <polyline points="12 7 12 12 15 14" />
                                                        </svg>
                                                    )}
                                                </span>

                                                <div className="qcal-uh-info">
                                                    <div className="qcal-uh-title-row">
                                                        <strong>UH {uh}</strong>
                                                        {isDone && latestRecord ? (
                                                            <span
                                                                className={`qcal-status-badge ${
                                                                    latestRecord.status === 'Conforme' ? 'conforme' : 'nc'
                                                                }`}
                                                            >
                                                                Concluída · {latestRecord.conformityPercent}%
                                                            </span>
                                                        ) : (
                                                            <span
                                                                className={`qcal-status-badge ${
                                                                    selectedDate < todayStr ? 'overdue' : 'pending'
                                                                }`}
                                                            >
                                                                {selectedDate < todayStr ? 'Não vistoriada' : 'Pendente'}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {isDone && latestRecord ? (
                                                        <span className="qcal-uh-meta">
                                                            {latestRecord.status} · {latestRecord.time}
                                                            {latestRecord.inspector ? ` · ${latestRecord.inspector}` : ''}
                                                        </span>
                                                    ) : (
                                                        <span className="qcal-uh-meta">
                                                            Aguardando checklist da qualidade em {formatDateBR(selectedDate)}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            <button
                                                type="button"
                                                className="qcal-uh-remove"
                                                onClick={() => handleRemoveUh(uh)}
                                                disabled={isSaving}
                                                aria-label={`Remover UH ${uh} da programação`}
                                                title="Remover da programação"
                                            >
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <line x1="18" y1="6" x2="6" y2="18" />
                                                    <line x1="6" y1="6" x2="18" y2="18" />
                                                </svg>
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>

                            {/* Extra inspections done on that day outside the plan */}
                            {unscheduledDoneRecords.length > 0 ? (
                                <div className="qcal-extras-box">
                                    <h4>
                                        Vistoriadas fora da programação ({unscheduledDoneRecords.length})
                                    </h4>
                                    <div className="qcal-extras-chips">
                                        {unscheduledDoneRecords.map((rec) => (
                                            <span
                                                key={rec.id}
                                                className={`qcal-extra-chip ${
                                                    rec.status === 'Conforme' ? 'conforme' : 'nc'
                                                }`}
                                                title={`${rec.status} (${rec.conformityPercent}%) às ${rec.time}`}
                                            >
                                                UH {rec.uh} · {rec.conformityPercent}%
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ) : null}
                        </>
                    )}
                </aside>
            </section>
        </>
    )
}
