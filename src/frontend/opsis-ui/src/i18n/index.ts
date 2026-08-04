import i18n from "i18next";
import { initReactI18next } from "react-i18next";

const en = {
	splash: {
		connecting: "Connecting to Opsis…",
		startingEngine: "Starting analysis engine…",
		ready: "Ready",
		degraded: "The analysis engine isn't running yet. Monitoring is still available.",
		dismiss: "Dismiss startup warning",
	},
	watchdogNotificationTitle: "{{name}} is still suspended",
	watchdogNotificationDetail: "Argus has kept it paused for {{count}} minutes.",
	argusValidationAccuracyTitle: "Validation Accuracy",
	argusValidationAccuracy: "real normal data + simulated CPU/RAM faults",
	analyticsGpuUsage: "Avg GPU Usage",
	analyticsGpuTemp: "Avg GPU Temp",
	shell: {
		sections: { monitor: "MONITOR", optimise: "OPTIMISE", analyse: "ANALYSE" },
		nav: {
			overview: "Overview", cpu: "CPU", ram: "RAM", processes: "Processes", gpu: "GPU",
			priorities: "Priorities", argus: "Argus", analytics: "Analytics", database: "Database",
			risk: "Risk", settings: "Settings",
		},
		modes: {
			title: "SWITCH MODE", manual: "Off — Manual", empty: "No saved modes yet.",
			manage: "Manage modes", button: "Modes",
		},
		status: {
			paused: "Paused", offline: "Offline", live: "Live", justNow: "just now",
			secondsAgo: "{{count}}s ago", minutesAgo: "{{count}}m ago", stopped: "stopped {{count}}s ago",
			noSignal: "no signal", resume: "Resume", pause: "Pause",
			deletingDb: "Deleting DB…", optimizingDb: "Optimizing DB…", retraining: "Retraining…",
			pleaseWait: "please wait",
		},
		pauseBanner: "Monitoring is paused. The engine has stopped collecting and writing to the database.",
		pauseAction: "Hit Resume above or toggle it in Settings.",
	},
	settings: {
		pageTitle: "Settings",
		sections: {
			monitoring: "MONITORING ENGINE", data: "DATA & STORAGE", interface: "INTERFACE",
			support: "SUPPORT", language: "LANGUAGE", account: "ACCOUNT & LICENSE",
		},
		safeMode: { title: "Safe Mode", description: "When enabled, Opsis will not make automatic changes to process priorities or hardware settings — all optimisations require your approval.", warning: "Opsis is actively managing your system." },
		allowKill: { title: "Allow Argus to kill processes", description: "Lets Argus terminate high-risk, misbehaving processes. It always asks for your approval first. When off, Argus can only slow down or pause them." },
		retrain: { title: "Argus retrain", description: "How often Argus retrains itself on fresh data", next: "next in {{countdown}}", recommended: "recommended", recommendedMet: "✓ recommended", days: "days", lockedSoon: "Locked because retraining starts in less than 5 minutes.", lockedRetraining: "Locked while Argus is retraining." },
		inactiveSuspend: { title: "Suspend unused processes", description: "Suspends an app that hasn't had window focus for this long — based on foreground time, not CPU or RAM usage. Available only in Off — Manual mode with no priorities set.", minutes: "min", off: "Off", available: "Available — Off mode with no priorities", lockedMode: "Locked while {{mode}} mode is active", lockedPriorities: "Locked while priorities are set" },
		alphaExport: { title: "Alpha testing data", description: "Copy a versioned JSON report containing database statistics, Analytics, Argus model results, Risk, and the current test configuration. Raw process history is excluded.", button: "Copy data", copying: "Collecting…", copied: "Copied!", error: "Could not copy the report. Make sure the backend is running and try again." },
		optimize: { title: "Optimize database size", description: "Compacts old detailed telemetry into daily summaries while retaining important app baselines, trends, and Argus history. Recent detail is untouched.", button: "Optimize", running: "Optimizing{{day}}…", queued: "Queued…" },
		reset: { title: "Reset database", description: "Permanently erases all stored telemetry and learned historical baselines. Your settings and modes are kept. This cannot be undone.", button: "Delete", deleting: "Deleting…" },
		startup: { title: "Start Opsis automatically on Windows startup", description: "Uses a highest-privilege Windows scheduled task so startup does not show a UAC prompt" },
		argusStartup: { title: "Start Argus automatically on Opsis startup", description: "Automatically enables Argus when Opsis starts" },
		tray: { title: "Minimise to system tray on close", description: "Keeps the engine running in the background" },
		riskAlerts: { title: "Risk score alerts", description: "Notify when a process exceeds a score of 90" },
		argusNotifications: { title: "Argus notifications", description: "Notify when Argus has recommendations or commits auto-actions.", safeModeNote: "Safe Mode relies on these to ask for your approval.", recommended: "recommended with Safe Mode" },
		groupArgusNotifications: { title: "Group notifications per app", description: "Combine related process notifications under their app. Standalone processes still appear individually." },
		watchdog: { title: "Suspended process watchdog", description: "Notify when a process has been paused by Argus for longer than this", minutes: "min" },
		help: { title: "Help Me", description: "Report issues and share feedback here.", aria: "Show contact email" },
		tutorial: { title: "Replay tutorial", description: "Walk through the Opsis onboarding tour again", button: "Replay Tutorial" },
		language: { title: "Language", description: "Display language for the Opsis interface", english: "English", portuguese: "Portuguese (Brazil)" },
		account: { title: "Opsis Account", connected: "Connected as", login: "Log in", subscription: "Subscription", currentPlan: "Your current Opsis plan" },
		dialogs: {
			retrainLockTitle: "Lock the retrain schedule?", retrainLockMessage: "This change puts retraining within 5 minutes. The interval will lock immediately and cannot be changed until retraining finishes.", retrainLockConfirm: "Change and lock",
			deleteTitle: "Delete the database?", deleteMessage: "This permanently erases all stored telemetry, including Argus training history and the with/without efficiency history. Your settings and modes are kept. This cannot be undone.", deleteConfirm: "Delete everything",
			optimizeTitle: "Optimize database size?", optimizeMessage: "This converts old per-tick telemetry into daily summaries containing averages, peaks, and per-app totals. Recent detail is untouched. Some granular history is permanently removed, but important baselines and trends are retained.", optimizeConfirm: "Optimize",
		},
	},
	database: {
		overview: "Database Overview", storageLabel: "DATABASE STORAGE", storageOff: "Storage off", noSignal: "No signal", storing: "Storing", on: "On", off: "Off",
		turnOffTitle: "Turn database storage off", turnOnTitle: "Turn database storage on",
		stats: { total: "Total Records Stored", lastHourRows: "Rows Saved (Last Hour)", lastHourStorage: "Storage Last Hour", size: "Database Size" },
		growth: "Storage Growth Over Time", process: "Process", dataShare: "{{resource}} Data Share",
		rows: "Rows", storage: "Storage", tables: "Tables", export: "Export", noData: "No data yet", noRows: "No rows yet",
		rowCount: "{{count}} rows", showing: "Showing {{start}}–{{end}} of {{total}} rows", ranges: { "1W": "1W", "2W": "2W", "4W": "4W" },
		columns: { timestamp: "Timestamp", usage: "Usage", status: "Status", temperature: "Temp", averageClock: "Clock", clockSpeed: "Clock", powerDraw: "Power", isThrottling: "Throttling", usedGb: "Used GB", totalGb: "Total GB", availableGb: "Free GB", usagePercentage: "Usage", pageFileUsedGb: "Pagefile GB", name: "Name", pid: "PID", cpuUsage: "CPU", ramUsage: "RAM (MB)", priority: "Priority", riskScore: "Risk", isSuspicious: "Suspicious", argusEnabled: "Argus", vRamUsagePercent: "VRAM" },
		dialog: { title: "Turn off database storage?", message: "Opsis will stop saving telemetry to disk. Live optimization continues, but Argus cannot retrain on fresh data and Analytics history stops growing. You can turn storage back on at any time.", confirm: "Turn off storage" },
	},
	common: { noData: "no data", noDataYet: "No data yet", overview: "Overview", loading: "Loading…", updating: "Updating…", updatedJustNow: "Updated just now", updatedSecondsAgo: "Updated {{count}}s ago", updatedMinutesAgo: "Updated {{count}}m ago", process: "PROCESS", processes: "PROCESSES", actions: "Actions", app: "App", rows: "Rows", storage: "Storage", low: "Low", high: "High", critical: "Critical", normal: "Normal", idle: "Idle", average: "Average", closeNotification: "Close notification" },
	monitor: {
		cpu: { current: "CURRENT LOAD", average: "AVG", peak: "PEAK TODAY", threads: "THREADS", perCore: "Per-core load", coreAverage: "CPU core average" },
		ram: { available: "AVAILABLE", free: "free to allocate", average: "AVG", peak: "PEAK TODAY", memoryUsage: "MEMORY USAGE", pageFile: "Page File", chart: "Memory usage — last 60 minutes", consumers: "TOP RAM CONSUMERS", ramUsage: "RAM USAGE", allocation: "ALLOCATION MAP", apps: "Apps", cache: "Cache", system: "System", freeSegment: "Free" },
		gpu: { usage: "GPU USAGE", temperature: "CORE TEMP", clock: "CORE CLOCK", average: "AVG (1HR)", chart: "GPU usage — last 60 minutes", vram: "VRAM USAGE", pressure: "VRAM pressure high — texture streaming may stutter" },
		processes: { search: "Search by name, PID, or path…", metrics: "METRICS", identity: "IDENTITY", status: "STATUS", selected: "— selected", setPriority: "Set priority", settingPriority: "Setting priority…", restorePriority: "Restore priority", openLocation: "Open location", copyPath: "Copy path", copied: "Copied!", checking: "Collecting cache…", wait: "It may take a couple seconds for new processes to show up.", history: "Resource history", priority: "PRIORITY", risk: "RISK", parent: "parent", parentPid: "Parent PID", cpuUsage: "CPU usage", ramUsage: "RAM usage", gpuUsage: "GPU usage", signed: "Signed", suspicious: "Suspicious", suspended: "Suspended", yes: "Yes", no: "No", kill: "Kill process", resume: "Resume", suspend: "Suspend", filters: { suspicious: "Suspicious", unsigned: "Unsigned", noParent: "No Parent" }, filterPriorities: { "Idle": "Idle", "Below Normal": "Below Normal", "Normal": "Normal", "Above Normal": "Above Normal", "High": "High", "Real Time": "Real Time" }, priorities: { below: "Below Normal", above: "Above Normal", realtime: "Real Time" }, columns: { process: "PROCESS" } },
	},
	risk: { foundToday: "Risks Found Today", highRisk: "High Risk Processes", neutralizedToday: "Threats Neutralized Today", current: "Current Risk Level", activeHighRisk: "Active High-Risk Processes", realTime: "Real-time", noHighRisk: "No high-risk processes", lastWeeks: "Last 4 weeks", noActivity: "No activity data yet", noTrend: "No trend data yet", activity: "Risk Activity Heatmap", trend: "Risk Trend — Last 7 Days", elevated: "Elevated", high: "High", noThreats: "No active threats", aboveThreshold: "{{count}} processes above the risk threshold", suspicious: "flagged suspicious", resourceRisk: "elevated resource risk" },
	analytics: { totalActions: "Total Argus Actions", ramReclaimed: "Total RAM Reclaimed", cpuSaved: "CPU Hours Saved", efficiency: "Efficiency Score", comparison: "With vs Without Opsis", verdict: "Verdict —", comparisonReady: "comparing Argus-on vs your Argus-off baseline below.", comparisonMissing: "not enough data yet. Turn Argus off for a while to collect a baseline.", collected: "DATA COLLECTED", argusOn: "Argus On", argusOff: "Argus Off", rowsCount: "{{count}} rows", avgCpu: "Avg CPU", avgRam: "Avg RAM", peakRam: "Peak RAM", avgTemp: "Avg Temp", withArgus: "With Argus", withoutArgus: "Without", same: "same", lower: "lower", higher: "higher", runOff: "Run Argus off to compare", cpuLoad: "CPU LOAD", ramUsage: "RAM USAGE", baseline: "With Argus vs Argus-off baseline", cpuDistribution: "CPU Usage Distribution", ramDistribution: "RAM Usage Distribution", cpuInUse: "% CPU in use", ramInUse: "% RAM in use", whatOpsisDid: "What Opsis Did", reclaimed: "RAM Reclaimed", cumulative: "Cumulative — all time", cpuOptimised: "CPU Optimised", savedPerDay: "Processing saved per day", reclaimedSinceInstall: "reclaimed since install", savedThisPeriod: "saved this period", averageSuffix: "avg", actions: "actions", actionBreakdown: "Action Breakdown", biggestWins: "Biggest Wins", noActions: "No actions yet", noOptimisations: "No optimisations yet", maturity: "Argus Maturity", ready: "{{count}}% ready", collectingBaseline: "collecting baseline…", dataCollected: "Data collected", days: "{{count}} days", baselineOff: "Baseline (Argus off)", confidence: "Confidence", matured: "Fully matured", daysToGo: "~{{count}} day of use to full maturity", daysToGo_other: "~{{count}} days of use to full maturity", maturityNote: "Argus has a cold start — it needs data before it optimises well. Every time Argus is off, stored telemetry is labelled as the baseline and fills the with/without efficiency graphs.", app: "App", ramFreed: "RAM Freed" },
	argus: { actionsToday: "Actions Today", interventions: "interventions today", accuracy: "Accuracy", precision: "model precision", ramReclaimed: "RAM Reclaimed", frozenApps: "from frozen apps", spikes: "Spikes Caught", beforePeak: "caught before peak", engine: "ARGUS ENGINE", recommended: "RECOMMENDED", currentActivity: "CURRENT ACTIVITY", doingNow: "what Argus is doing now", idle: "Argus is idle — nothing to report", notScoring: "Argus isn't scoring right now — turn it on to see the live isolation forest.", warmingUp: "Argus is warming up — the first scoring pass lands in a few seconds.", isolation: "ANOMALY ISOLATION FOREST", isolationSubtitle: "Outliers isolated by random recursive partitioning across telemetry features", normalTelemetry: "Normal telemetry", anomaly: "Anomaly", partition: "Random partition", depth: "Isolation depth", trees: "trees ensembled", processes: "processes watched", found: "found right now", pending: "{{count}} pending", monitoring: "monitoring", autopilot: "autopilot", apply: "Apply", dismiss: "Dismiss", recommendation: "Argus recommendation", noPending: "No pending recommendations — Argus will ask before it acts.", autopilotOn: "Argus is on autopilot", autoActions: "{{count}} actions today · acting without prompts", actingAutomatically: "acting automatically without prompts", offline: "Offline", resting: "Resting", optimising: "Optimising", noSignal: "No signal", activeSweeping: "Active · sweeping", isState: "Argus is {{state}}", device: "Argus v1.0 · on-device", unreachable: "Can't reach the Opsis engine — is the backend running?", restingDescription: "Argus is resting — turn it on to resume optimizing your system.", watching: "Watching {{count}} processes in real time, rebalancing before slowdowns happen.", waiting: "Argus is waiting for processes to appear; this may take a couple seconds.", backendUnreachable: "Backend unreachable", turnOff: "Turn Argus off", turnOn: "Turn Argus on" },
	priorities: { savedModes: "SAVED MODES", modeName: "Mode name (e.g. Gaming)", manual: "Off — Manual", manualDescription: "No mode; you set priorities yourself", activeNow: "Active now", switchTo: "Switch to", current: "CURRENT PRIORITIES", excluded: "EXCLUDED — NEVER OPTIMISE", exclusionSearch: "Search apps or processes to exclude…", addPriority: "ADD A PRIORITY", prioritySearch: "Search apps or processes to prioritize…", noMatch: "No known process matches “{{query}}”.", listFull: "Priority list full! Remove a process to add another.", setByMode: "set by active mode", dragHint: "drag to reorder · top 3 get boosted resources", emptyMode: "This mode has no priorities.", noPriorities: "No priorities yet — search above to add up to {{count}}.", addExclusion: "Add exclusion", remove: "Remove", protected: "Protected", excludedDescription: "excluded — never throttled or suspended", newMode: "New mode", modePriorities: "Priorities — up to {{count}}", modeExclusions: "Excluded in this mode", searchModeExclusions: "Search apps or processes to exclude in this mode…", excludedByMode: "{{emoji}} {{name}} — excluded while this mode is active", deleteModeTitle: "Delete mode?", deleteModeMessage: "Delete {{emoji}} {{name}}?", deleteActiveModeWarning: "This mode is active. Deleting it switches back to Manual.", delete: "Delete", maxReached: "Max reached — remove one to add another", searchApps: "Search apps to add…", cancel: "Cancel", updateMode: "Update mode", saveMode: "Save mode", noApps: "No apps", previouslySeen: "previously seen", searchHistoryNote: "Processes appear here after they have been opened at least once while Opsis was running.", modeNeedsProcess: "Add at least one process before saving this mode." },
	analyticsExtra: { appsOptimized: "Apps Optimized", cpuTimeSaved: "CPU Time Saved", compositeDescription: "Composite of all metrics — higher is better", noData: "no data", scoreHistory: "Score history will appear here", thermal: "Thermal", responsiveness: "Responsiveness", withOpsis: "With Opsis", withoutOpsis: "Without Opsis", distributionSubtitle: "How often usage sat in each range — Argus on vs off", on: "On", off: "Off", delta: "{{sign}}{{count}} pts from last week", action: { priorityReduced: "Priority reduced", throttled: "Throttled", suspended: "Suspended", killed: "Killed" } },
	argusManaged: { title: "ARGUS-MANAGED PROCESSES", visibleCount: "{{count}} shown", allClear: "All clear", noMatches: "No matches", group: "Group", filter: "Filter managed processes", all: "All", boosted: "Boosted", reduced: "Reduced", suspended: "Suspended", killed: "Killed", resume: "Resume", restore: "Restore", working: "Working…", processCount: "{{count}} process", processCount_other: "{{count}} processes", killCount: "Killed {{count}} time", killCount_other: "Killed {{count}} times" },
};

const ptBR = {
	splash: {
		connecting: "Conectando ao Opsis…",
		startingEngine: "Iniciando o mecanismo de análise…",
		ready: "Pronto",
		degraded: "O mecanismo de análise ainda não está em execução. O monitoramento continua disponível.",
		dismiss: "Dispensar aviso de inicialização",
	},
	watchdogNotificationTitle: "{{name}} ainda está suspenso",
	watchdogNotificationDetail: "O Argus o manteve pausado por {{count}} minutos.",
	argusValidationAccuracyTitle: "Precisão de validação",
	argusValidationAccuracy: "dados normais reais + falhas simuladas de CPU/RAM",
	analyticsGpuUsage: "Uso médio da GPU",
	analyticsGpuTemp: "Temperatura média da GPU",
	shell: {
		sections: { monitor: "MONITORAR", optimise: "OTIMIZAR", analyse: "ANALISAR" },
		nav: {
			overview: "Visão geral", cpu: "CPU", ram: "RAM", processes: "Processos", gpu: "GPU",
			priorities: "Prioridades", argus: "Argus", analytics: "Análises", database: "Database",
			risk: "Risco", settings: "Configurações",
		},
		modes: {
			title: "TROCAR MODO", manual: "Desativado — Manual", empty: "Nenhum modo salvo.",
			manage: "Gerenciar modos", button: "Modos",
		},
		status: {
			paused: "Pausado", offline: "Offline", live: "Ao vivo", justNow: "agora",
			secondsAgo: "há {{count}}s", minutesAgo: "há {{count}}min", stopped: "parado há {{count}}s",
			noSignal: "sem sinal", resume: "Retomar", pause: "Pausar",
			deletingDb: "Excluindo BD…", optimizingDb: "Otimizando BD…", retraining: "Retreinando…",
			pleaseWait: "aguarde",
		},
		pauseBanner: "O monitoramento está pausado. O mecanismo parou de coletar e gravar dados no banco.",
		pauseAction: "Clique em Retomar acima ou altere a opção nas Configurações.",
	},
	settings: {
		pageTitle: "Configurações",
		sections: {
			monitoring: "MECANISMO DE MONITORAMENTO", data: "DADOS E ARMAZENAMENTO", interface: "INTERFACE",
			support: "SUPORTE", language: "IDIOMA", account: "CONTA E LICENÇA",
		},
		safeMode: { title: "Modo seguro", description: "Quando ativado, o Opsis não fará alterações automáticas nas prioridades dos processos ou nas configurações de hardware — todas as otimizações exigem sua aprovação.", warning: "O Opsis está gerenciando ativamente o seu sistema." },
		allowKill: { title: "Permitir que o Argus encerre processos", description: "Permite que o Argus encerre processos de alto risco ou com comportamento inadequado. Ele sempre solicita sua aprovação primeiro. Quando desativado, o Argus só pode reduzir a prioridade ou pausar processos." },
		retrain: { title: "Retreinamento do Argus", description: "Frequência com que o Argus é retreinado com dados recentes", next: "próximo em {{countdown}}", recommended: "recomendado", recommendedMet: "✓ recomendado", days: "dias", lockedSoon: "Bloqueado porque o retreinamento começa em menos de 5 minutos.", lockedRetraining: "Bloqueado enquanto o Argus está sendo retreinado." },
		inactiveSuspend: { title: "Suspender processos não utilizados", description: "Suspende um aplicativo que não está em foco há pelo menos este período — baseado no tempo em primeiro plano, não no uso de CPU ou RAM. Disponível somente no modo Desativado — Manual, sem prioridades definidas.", minutes: "min", off: "Desativado", available: "Disponível — modo desativado e sem prioridades", lockedMode: "Bloqueado enquanto o modo {{mode}} estiver ativo", lockedPriorities: "Bloqueado enquanto houver prioridades definidas" },
		alphaExport: { title: "Dados do teste alfa", description: "Copie um relatório JSON versionado com estatísticas do database, Análises, resultados do modelo Argus, Risco e a configuração atual do teste. O histórico bruto de processos não é incluído.", button: "Copiar dados", copying: "Coletando…", copied: "Copiado!", error: "Não foi possível copiar o relatório. Verifique se o backend está em execução e tente novamente." },
		optimize: { title: "Otimizar tamanho do banco de dados", description: "Compacta telemetria detalhada antiga em resumos diários, mantendo linhas de base de aplicativos importantes, tendências e o histórico do Argus. Os dados recentes permanecem intactos.", button: "Otimizar", running: "Otimizando{{day}}…", queued: "Na fila…" },
		reset: { title: "Redefinir banco de dados", description: "Apaga permanentemente toda a telemetria armazenada e as linhas de base históricas aprendidas. Suas configurações e modos serão mantidos. Esta ação não pode ser desfeita.", button: "Excluir", deleting: "Excluindo…" },
		startup: { title: "Iniciar o Opsis automaticamente com o Windows", description: "Registra uma entrada de inicialização no Registro do Windows" },
		argusStartup: { title: "Iniciar o Argus automaticamente com o Opsis", description: "Ativa o Argus automaticamente quando o Opsis inicia" },
		tray: { title: "Minimizar para a bandeja do sistema ao fechar", description: "Mantém o mecanismo em execução em segundo plano" },
		riskAlerts: { title: "Alertas de pontuação de risco", description: "Notificar quando um processo ultrapassar a pontuação 90" },
		argusNotifications: { title: "Notificações do Argus", description: "Notificar quando o Argus tiver recomendações ou executar ações automáticas.", safeModeNote: "O Modo seguro depende dessas notificações para solicitar sua aprovação.", recommended: "recomendado com o Modo seguro" },
		groupArgusNotifications: { title: "Agrupar notificações por aplicativo", description: "Combina notificações de processos relacionados no aplicativo correspondente. Processos independentes continuam aparecendo individualmente." },
		watchdog: { title: "Monitor de processos suspensos", description: "Notificar quando um processo estiver pausado pelo Argus por mais do que este período", minutes: "min" },
		help: { title: "Ajuda", description: "Relate problemas e envie seus comentários aqui.", aria: "Mostrar e-mail de contato" },
		tutorial: { title: "Repetir tutorial", description: "Percorra novamente o tutorial de introdução do Opsis", button: "Repetir tutorial" },
		language: { title: "Idioma", description: "Idioma exibido na interface do Opsis", english: "Inglês", portuguese: "Português (Brasil)" },
		account: { title: "Conta Opsis", connected: "Conectado como", login: "Entrar", subscription: "Assinatura", currentPlan: "Seu plano atual do Opsis" },
		dialogs: {
			retrainLockTitle: "Bloquear a agenda de retreinamento?", retrainLockMessage: "Esta alteração fará o retreinamento começar em até 5 minutos. O intervalo será bloqueado imediatamente e não poderá ser alterado até o fim do retreinamento.", retrainLockConfirm: "Alterar e bloquear",
			deleteTitle: "Excluir o banco de dados?", deleteMessage: "Isso apaga permanentemente toda a telemetria armazenada, incluindo o histórico de treinamento do Argus e o histórico de eficiência com e sem o Argus. Suas configurações e modos serão mantidos. Esta ação não pode ser desfeita.", deleteConfirm: "Excluir tudo",
			optimizeTitle: "Otimizar o tamanho do banco de dados?", optimizeMessage: "Isso converte telemetria antiga por leitura em resumos diários com médias, picos e totais por aplicativo. Os detalhes recentes permanecem intactos. Parte do histórico detalhado será removida permanentemente, mas as principais linhas de base e tendências serão mantidas.", optimizeConfirm: "Otimizar",
		},
	},
	database: {
		overview: "Visão geral da Database", storageLabel: "ARMAZENAMENTO DA DATABASE", storageOff: "Armazenamento desativado", noSignal: "Sem sinal", storing: "Armazenando", on: "Ativado", off: "Desativado",
		turnOffTitle: "Desativar armazenamento da Database", turnOnTitle: "Ativar armazenamento da Database",
		stats: { total: "Total de registros armazenados", lastHourRows: "Linhas salvas na última hora", lastHourStorage: "Armazenamento na última hora", size: "Tamanho da Database" },
		growth: "Crescimento do armazenamento ao longo do tempo", process: "Processos", dataShare: "Participação de dados: {{resource}}",
		rows: "Linhas", storage: "Armazenamento", tables: "Tabelas", export: "Exportar", noData: "Nenhum dado ainda", noRows: "Nenhuma linha ainda",
		rowCount: "{{count}} linhas", showing: "Exibindo {{start}}–{{end}} de {{total}} linhas", ranges: { "1W": "1S", "2W": "2S", "4W": "4S" },
		columns: { timestamp: "Data e hora", usage: "Uso", status: "Status", temperature: "Temp.", averageClock: "Clock", clockSpeed: "Clock", powerDraw: "Potência", isThrottling: "Limitação", usedGb: "GB usados", totalGb: "GB totais", availableGb: "GB livres", usagePercentage: "Uso", pageFileUsedGb: "Arquivo de paginação (GB)", name: "Nome", pid: "PID", cpuUsage: "CPU", ramUsage: "RAM (MB)", priority: "Prioridade", riskScore: "Risco", isSuspicious: "Suspeito", argusEnabled: "Argus", vRamUsagePercent: "VRAM" },
		dialog: { title: "Desativar o armazenamento da Database?", message: "O Opsis deixará de salvar telemetria no disco. A otimização ao vivo continuará, mas o Argus não poderá ser retreinado com dados recentes e o histórico de análises deixará de crescer. Você poderá reativar o armazenamento a qualquer momento.", confirm: "Desativar armazenamento" },
	},
	common: { noData: "sem dados", noDataYet: "Nenhum dado ainda", overview: "Visão geral", loading: "Carregando…", updating: "Atualizando…", updatedJustNow: "Atualizado agora", updatedSecondsAgo: "Atualizado há {{count}}s", updatedMinutesAgo: "Atualizado há {{count}}m", process: "PROCESSO", processes: "PROCESSOS", actions: "Ações", app: "Aplicativo", rows: "Linhas", storage: "Armazenamento", low: "Baixo", high: "Alto", critical: "Crítico", normal: "Normal", idle: "Inativo", average: "Média", closeNotification: "Fechar notificação" },
	monitor: {
		cpu: { current: "CARGA ATUAL", average: "MÉDIA", peak: "PICO DE HOJE", threads: "THREADS", perCore: "Carga por núcleo", coreAverage: "Média dos núcleos da CPU" },
		ram: { available: "DISPONÍVEL", free: "livre para alocação", average: "MÉDIA", peak: "PICO DE HOJE", memoryUsage: "USO DE MEMÓRIA", pageFile: "Arquivo de paginação", chart: "Uso de memória — últimos 60 minutos", consumers: "MAIORES CONSUMIDORES DE RAM", ramUsage: "USO DE RAM", allocation: "MAPA DE ALOCAÇÃO", apps: "Aplicativos", cache: "Cache", system: "Sistema", freeSegment: "Livre" },
		gpu: { usage: "USO DA GPU", temperature: "TEMPERATURA DO NÚCLEO", clock: "CLOCK DO NÚCLEO", average: "MÉDIA (1H)", chart: "Uso da GPU — últimos 60 minutos", vram: "USO DE VRAM", pressure: "Pressão alta de VRAM — o streaming de texturas pode apresentar travamentos" },
		processes: { search: "Pesquisar por nome, PID ou caminho…", metrics: "MÉTRICAS", identity: "IDENTIDADE", status: "STATUS", selected: "— selecionado", setPriority: "Definir prioridade", settingPriority: "Definindo prioridade…", restorePriority: "Restaurar prioridade", openLocation: "Abrir local", copyPath: "Copiar caminho", copied: "Copiado!", checking: "Coletando cache…", wait: "Novos processos podem levar alguns segundos para aparecer.", history: "Histórico de recursos", priority: "PRIORIDADE", risk: "RISCO", parent: "pai", parentPid: "PID pai", cpuUsage: "Uso da CPU", ramUsage: "Uso de RAM", gpuUsage: "Uso da GPU", signed: "Assinado", suspicious: "Suspeito", suspended: "Suspenso", yes: "Sim", no: "Não", kill: "Encerrar processo", resume: "Retomar", suspend: "Suspender", filters: { suspicious: "Suspeitos", unsigned: "Não assinados", noParent: "Sem processo pai" }, filterPriorities: { "Idle": "Inativo", "Below Normal": "Abaixo do normal", "Normal": "Normal", "Above Normal": "Acima do normal", "High": "Alta", "Real Time": "Tempo real" }, priorities: { below: "Abaixo do normal", above: "Acima do normal", realtime: "Tempo real" }, columns: { process: "PROCESSO" } },
	},
	risk: { foundToday: "Riscos encontrados hoje", highRisk: "Processos de alto risco", neutralizedToday: "Ameaças neutralizadas hoje", current: "Nível de risco atual", activeHighRisk: "Processos ativos de alto risco", realTime: "Tempo real", noHighRisk: "Nenhum processo de alto risco", lastWeeks: "Últimas 4 semanas", noActivity: "Nenhum dado de atividade ainda", noTrend: "Nenhum dado de tendência ainda", activity: "Mapa de atividade de risco", trend: "Tendência de risco — últimos 7 dias", elevated: "Elevado", high: "Alto", noThreats: "Nenhuma ameaça ativa", aboveThreshold: "{{count}} processos acima do limite de risco", suspicious: "marcado como suspeito", resourceRisk: "risco elevado de recursos" },
	analytics: { totalActions: "Total de ações do Argus", ramReclaimed: "Total de RAM recuperada", cpuSaved: "Horas de CPU economizadas", efficiency: "Pontuação de eficiência", comparison: "Com e sem o Opsis", verdict: "Veredito —", comparisonReady: "comparando o Argus ativado com sua linha de base sem Argus abaixo.", comparisonMissing: "ainda não há dados suficientes. Desative o Argus por um período para coletar uma linha de base.", collected: "DADOS COLETADOS", argusOn: "Argus ativado", argusOff: "Argus desativado", rowsCount: "{{count}} linhas", avgCpu: "Média da CPU", avgRam: "Média da RAM", peakRam: "Pico de RAM", avgTemp: "Temperatura média", withArgus: "Com Argus", withoutArgus: "Sem Argus", same: "igual", lower: "menor", higher: "maior", runOff: "Desative o Argus para comparar", cpuLoad: "CARGA DA CPU", ramUsage: "USO DE RAM", baseline: "Com Argus versus linha de base sem Argus", cpuDistribution: "Distribuição do uso da CPU", ramDistribution: "Distribuição do uso de RAM", cpuInUse: "% de CPU em uso", ramInUse: "% de RAM em uso", whatOpsisDid: "O que o Opsis fez", reclaimed: "RAM recuperada", cumulative: "Acumulado — todo o período", cpuOptimised: "CPU otimizada", savedPerDay: "Processamento economizado por dia", reclaimedSinceInstall: "recuperada desde a instalação", savedThisPeriod: "economizadas neste período", averageSuffix: "média", actions: "ações", actionBreakdown: "Distribuição das ações", biggestWins: "Maiores ganhos", noActions: "Nenhuma ação ainda", noOptimisations: "Nenhuma otimização ainda", maturity: "Maturidade do Argus", ready: "{{count}}% pronto", collectingBaseline: "coletando linha de base…", dataCollected: "Dados coletados", days: "{{count}} dias", baselineOff: "Linha de base (Argus desativado)", confidence: "Confiança", matured: "Totalmente maduro", daysToGo: "~{{count}} dia de uso até a maturidade total", daysToGo_other: "~{{count}} dias de uso até a maturidade total", maturityNote: "O Argus começa sem conhecer o sistema — ele precisa de dados para otimizar bem. Sempre que o Argus está desativado, a telemetria armazenada é marcada como linha de base e preenche os gráficos de eficiência com e sem o Argus.", app: "Aplicativo", ramFreed: "RAM liberada" },
	argus: { actionsToday: "Ações hoje", interventions: "intervenções hoje", accuracy: "Precisão", precision: "precisão do modelo", ramReclaimed: "RAM recuperada", frozenApps: "de aplicativos congelados", spikes: "Picos detectados", beforePeak: "detectados antes do pico", engine: "MECANISMO ARGUS", recommended: "RECOMENDADO", currentActivity: "ATIVIDADE ATUAL", doingNow: "o que o Argus está fazendo agora", idle: "O Argus está inativo — nada a relatar", notScoring: "O Argus não está analisando agora — ative-o para ver a floresta de isolamento ao vivo.", warmingUp: "O Argus está aquecendo — a primeira análise aparece em alguns segundos.", isolation: "FLORESTA DE ISOLAMENTO DE ANOMALIAS", isolationSubtitle: "Valores atípicos isolados por particionamento recursivo aleatório dos recursos de telemetria", normalTelemetry: "Telemetria normal", anomaly: "Anomalia", partition: "Partição aleatória", depth: "Profundidade de isolamento", trees: "árvores combinadas", processes: "processos observados", found: "encontrados agora", pending: "{{count}} pendentes", monitoring: "monitorando", autopilot: "piloto automático", apply: "Aplicar", dismiss: "Descartar", recommendation: "Recomendação do Argus", noPending: "Nenhuma recomendação pendente — o Argus perguntará antes de agir.", autopilotOn: "O Argus está no piloto automático", autoActions: "{{count}} ações hoje · agindo sem solicitações", actingAutomatically: "agindo automaticamente sem solicitações", offline: "Offline", resting: "Em repouso", optimising: "Otimizando", noSignal: "Sem sinal", activeSweeping: "Ativo · verificando", isState: "O Argus está {{state}}", device: "Argus v1.0 · no dispositivo", unreachable: "Não foi possível acessar o mecanismo do Opsis — o backend está em execução?", restingDescription: "O Argus está em repouso — ative-o para continuar otimizando o sistema.", watching: "Observando {{count}} processos em tempo real e rebalanceando antes de ocorrerem lentidões.", waiting: "O Argus está aguardando processos; isso pode levar alguns segundos.", backendUnreachable: "Backend inacessível", turnOff: "Desativar Argus", turnOn: "Ativar Argus" },
	priorities: { savedModes: "MODOS SALVOS", modeName: "Nome do modo (ex.: Jogos)", manual: "Desativado — Manual", manualDescription: "Sem modo; você define as prioridades", activeNow: "Ativo agora", switchTo: "Alternar para", current: "PRIORIDADES ATUAIS", excluded: "EXCLUÍDOS — NUNCA OTIMIZAR", exclusionSearch: "Pesquisar aplicativos ou processos para excluir…", addPriority: "ADICIONAR PRIORIDADE", prioritySearch: "Pesquisar aplicativos ou processos para priorizar…", noMatch: "Nenhum processo conhecido corresponde a “{{query}}”.", listFull: "A lista de prioridades está cheia! Remova um processo para adicionar outro.", setByMode: "definido pelo modo ativo", dragHint: "arraste para reordenar · os 3 primeiros recebem mais recursos", emptyMode: "Este modo não tem prioridades.", noPriorities: "Nenhuma prioridade ainda — pesquise acima para adicionar até {{count}}.", addExclusion: "Adicionar exclusão", remove: "Remover", protected: "Protegido", excludedDescription: "excluído — nunca limitado ou suspenso", newMode: "Novo modo", modePriorities: "Prioridades — até {{count}}", modeExclusions: "Excluídos neste modo", searchModeExclusions: "Pesquisar aplicativos ou processos para excluir neste modo…", excludedByMode: "{{emoji}} {{name}} — excluído enquanto este modo estiver ativo", deleteModeTitle: "Excluir modo?", deleteModeMessage: "Excluir {{emoji}} {{name}}?", deleteActiveModeWarning: "Este modo está ativo. Ao excluí-lo, o modo Manual será ativado.", delete: "Excluir", maxReached: "Limite atingido — remova um para adicionar outro", searchApps: "Pesquisar aplicativos para adicionar…", cancel: "Cancelar", updateMode: "Atualizar modo", saveMode: "Salvar modo", noApps: "Nenhum aplicativo", previouslySeen: "visto anteriormente", searchHistoryNote: "Os processos aparecem aqui depois de serem abertos pelo menos uma vez enquanto o Opsis estava em execução.", modeNeedsProcess: "Adicione pelo menos um processo antes de salvar este modo." },
	analyticsExtra: { appsOptimized: "Aplicativos otimizados", cpuTimeSaved: "Tempo de CPU economizado", compositeDescription: "Combinação de todas as métricas — quanto maior, melhor", noData: "sem dados", scoreHistory: "O histórico da pontuação aparecerá aqui", thermal: "Térmica", responsiveness: "Responsividade", withOpsis: "Com Opsis", withoutOpsis: "Sem Opsis", distributionSubtitle: "Frequência de uso em cada faixa — Argus ativado e desativado", on: "Ativado", off: "Desativado", delta: "{{sign}}{{count}} pts desde a semana passada", action: { priorityReduced: "Prioridade reduzida", throttled: "Limitado", suspended: "Suspenso", killed: "Encerrado" } },
	argusManaged: { title: "PROCESSOS GERENCIADOS PELO ARGUS", visibleCount: "{{count}} exibidos", allClear: "Tudo certo", noMatches: "Nenhum resultado", group: "Agrupar", filter: "Filtrar processos gerenciados", all: "Todos", boosted: "Impulsionado", reduced: "Reduzido", suspended: "Suspenso", killed: "Encerrado", resume: "Retomar", restore: "Restaurar", working: "Processando…", processCount: "{{count}} processo", processCount_other: "{{count}} processos", killCount: "Encerrado {{count}} vez", killCount_other: "Encerrado {{count}} vezes" },
};

function savedLanguage() {
	try {
		const settings = JSON.parse(localStorage.getItem("opsis-settings") ?? "{}");
		return settings.language === "pt-BR" ? "pt-BR" : "en";
	} catch {
		return "en";
	}
}

void i18n.use(initReactI18next).init({
	resources: { en: { translation: en }, "pt-BR": { translation: ptBR } },
	lng: savedLanguage(),
	fallbackLng: "en",
	interpolation: { escapeValue: false },
	returnNull: false,
});

export default i18n;
