import type { chat as zh } from "../zh-CN/chat.ts";

/** chat namespace dictionary (日本語) */
export const chat: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 共通
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[画像]",
  "chat.common.imageAlt": "画像",
  "chat.common.listSeparator": "、",
  "chat.settings.saveFailed": "設定の保存に失敗しました",

  // ---------------------------------------------------------------------------
  // 曜日 / 日付
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "日",
  "chat.weekday.1": "月",
  "chat.weekday.2": "火",
  "chat.weekday.3": "水",
  "chat.weekday.4": "木",
  "chat.weekday.5": "金",
  "chat.weekday.6": "土",

  // ---------------------------------------------------------------------------
  // Agent セレクター
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "準備完了",
  "chat.agentSelector.notDetected": "未検出",
  "chat.agentSelector.detecting": "検出中…",
  "chat.agentSelector.selectAgent": "Agent を選択",
  "chat.agentSelector.lockedTitle": "セッションが開始されているため、Agent は変更できません",
  "chat.agentSelector.chooseTitle": "このセッションで使用する Agent を選択",
  "chat.agentSelector.menuHint": "この新しいセッションで使用する Agent を選択",
  "chat.agentSelector.empty": "利用可能な Agent が見つかりません",
  "chat.agentSelector.notInstalled": "未インストール",
  "chat.agentNotInstalled.title": "利用可能な Agent CLI が検出されません",
  "chat.agentNotInstalled.desc": "エージェントのコマンドラインツールがインストールされていないか検出できません。メッセージを送信する前にインストールしてください。",
  "chat.agentNotInstalled.action": "インストール",
  "chat.agentSelector.configHint": "モデルや権限などの実行設定は「Agent 設定」を継承します",

  // ---------------------------------------------------------------------------
  // メッセージ一覧
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "以前のメッセージを読み込み中…",
  "chat.messages.loadEarlierFailed": "読み込みに失敗しました。クリックして再試行",
  "chat.messages.loadEarlier": "以前のメッセージを読み込む",
  "chat.messages.followDefaultModel": "デフォルトモデルに従う",
  "chat.messages.historyRestoring": "履歴を復元中",
  "chat.messages.historyLoadFailed": "履歴の読み込みに失敗しました",
  "chat.messages.emptyMessage": "（空のメッセージ）",
  "chat.messages.creatingSession": "セッションを作成して送信中…",
  "chat.messages.editTitle": "入力欄に戻して編集を続ける",
  "chat.messages.editAria": "このメッセージを編集",
  "chat.messages.edit": "編集",
  "chat.messages.copyMessageTitle": "このメッセージをコピー",
  "chat.messages.copyAnswerTitle": "回答全体をコピー",
  "chat.messages.regenerateRunning": "現在のセッションが実行中です。終了後に再生成できます",
  "chat.messages.regenerateTitle": "この回答を再生成",
  "chat.messages.regenerate": "再生成",
  "chat.messages.copyFailedManual": "コピーに失敗しました。テキストを手動で選択してください",
  "chat.messages.copied": "コピーしました",
  "chat.messages.copy": "コピー",
  "chat.messages.running": "実行中",
  "chat.messages.expandAnswer": "回答全体を表示（全 {{count}} 文字）",
  "chat.messages.collapseAnswer": "回答を折りたたむ",
  "chat.messages.errorCopied": "エラーメッセージをコピーしました",
  "chat.messages.copyFailed": "コピーに失敗しました",
  "chat.messages.retryTurn": "このターンを再実行",
  "chat.messages.copyError": "エラーメッセージをコピー",

  // ---------------------------------------------------------------------------
  // 空セッションのスターター
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "現在のワークスペースを確認",
  "chat.empty.suggestion.workspace.description": "ディレクトリ構造と主要モジュールを確認",
  "chat.empty.suggestion.workspace.prompt":
    "現在のワークスペースを確認し、プロジェクト構成と主要モジュールを紹介してください。",
  "chat.empty.suggestion.requirement.label": "要件を分解",
  "chat.empty.suggestion.requirement.description": "要件を実行可能なタスクに分解",
  "chat.empty.suggestion.requirement.prompt":
    "要件があるので、実行可能な開発タスクに分解してください。",
  "chat.empty.suggestion.weekly.label": "週報を作成",
  "chat.empty.suggestion.weekly.description": "最近のコミットと変更をまとめる",
  "chat.empty.suggestion.weekly.prompt":
    "最近の作業に基づいて、今週の週報を作成してください。",
  "chat.empty.suggestion.troubleshoot.label": "問題を調査",
  "chat.empty.suggestion.troubleshoot.description": "ログとエラーから原因を探す",
  "chat.empty.suggestion.troubleshoot.prompt":
    "問題を調査したいので、まず重要な情報をいくつか質問してください。",
  "chat.empty.title": "タスクから始める",
  "chat.empty.subtitleProject":
    "「{{name}}」で作業を開始します。タスクを記述してください。ファイルの読み書きが必要な場合、Agent はそのディレクトリで実行します。",
  "chat.empty.subtitleNoProject":
    "タスクを記述してください。入力欄の横でワークスペースを紐づけると、Agent がローカルファイルを読み書きできます。",
  "chat.empty.noWorkspace": "ワークスペース未紐づけ",
  "chat.empty.shortcutHint":
    "Enter で送信 · Shift + Enter で改行 · @ でコンテンツを参照",
  "chat.empty.shortcutHintGroup":
    "Enter で送信 · Shift + Enter で改行 · @ でメンバー指定 · # でコンテンツを参照",

  // ---------------------------------------------------------------------------
  // 中央タブバー
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "ターミナル {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "このターミナルを閉じますか？",
  "chat.tabs.closeTerminalTitleMany": "これらの {{count}} 個のターミナルを閉じますか？",
  "chat.tabs.closeTerminalMessage":
    "実行中のコマンドは終了され、保存されていない操作は復元できません。",
  "chat.tabs.closeTerminalConfirm": "ターミナルを閉じる",
  "chat.tabs.chat": "会話",
  "chat.tabs.unsaved": "未保存",
  "chat.tabs.unsavedTitle": "未保存の変更があります",
  "chat.tabs.closeTabNamed": "{{name}} を閉じる",
  "chat.tabs.renameTerminal": "ターミナル名を変更",
  "chat.tabs.exited": "終了",
  "chat.tabs.running": "実行中",
  "chat.tabs.exitedTooltip": "ターミナルが終了しました（{{code}}）",
  "chat.tabs.runningTooltip": "ターミナル実行中",
  "chat.tabs.newTerminal": "新しいターミナル",
  "chat.tabs.close": "閉じる",
  "chat.tabs.closeOthers": "他を閉じる",
  "chat.tabs.closeLeft": "左側を閉じる",
  "chat.tabs.closeRight": "右側を閉じる",
  "chat.tabs.closeAll": "すべて閉じる",

  // ---------------------------------------------------------------------------
  // 入力欄
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "1 メッセージあたりの画像上限 {{max}} 枚に達しました。画像を減らしてから再試行してください",
  "chat.composer.images.countTrimmed":
    "1 メッセージ最大 {{max}} 枚までです。残り {{skipped}} 枚は添付されませんでした",
  "chat.composer.images.totalSizeExceeded":
    "画像の合計サイズが 20MB を超えたため、一部の画像が添付されませんでした。圧縮するか分割して送信してください",
  "chat.composer.images.processingWait": "画像を処理中です。少し待ってから送信してください",
  "chat.composer.images.processing": "画像を処理中…",
  "chat.composer.dropPathUnavailable":
    "このファイルのパスを取得できません。ワークスペースを紐づけてからドラッグしてください",
  "chat.composer.shortcut.send": "メッセージを送信",
  "chat.composer.shortcut.newline": "改行",
  "chat.composer.shortcut.pasteImage": "画像を貼り付け",
  "chat.composer.shortcut.reference": "ファイル / スキル / ナレッジベースを参照",
  "chat.composer.shortcut.dragFile": "ファイルをドロップ",
  "chat.composer.shortcut.addFileReference": "ファイル参照として追加",
  "chat.composer.shortcut.history": "送信済みの内容をさかのぼる",
  "chat.composer.shortcut.stopWhenEmpty": "入力欄が空のときにこのターンを停止",
  "chat.composer.shortcut.allowPermission": "ツールの承認を許可",
  "chat.composer.shortcut.denyPermission": "ツールの承認を拒否",
  "chat.composer.shortcut.commandPalette": "コマンドパレットを開く",
  "chat.composer.placeholder": "タスクを入力",
  "chat.composer.unsavedDraftLabel": "入力欄の未送信の下書き",
  "chat.composer.showWorkspaceFiles": "ワークスペースのファイルを表示",
  "chat.composer.dropHint": "離して画像やファイルを追加",
  "chat.composer.queue.title": "一時保管",
  "chat.composer.queue.stopping": "このターンを停止中…",
  "chat.composer.queue.autoSendAfterTurn": "このターン終了後に自動送信",
  "chat.composer.queue.paused": "一時停止中",
  "chat.composer.queue.sendNextTitle": "一時保管の次のメッセージを今すぐ送信",
  "chat.composer.queue.resume": "送信を再開",
  "chat.composer.queue.remove": "一時保管から削除",
  "chat.composer.removeReferenceAria": "参照 {{name}} を削除",
  "chat.composer.pendingImageAlt": "送信待ちの画像",
  "chat.composer.removeImage": "画像を削除",
  "chat.composer.inputAria": "メッセージ入力",
  "chat.composer.shortcutsTitle": "入力ショートカットの説明",
  "chat.composer.shortcutsHeading": "入力ショートカット",
  "chat.composer.send.imagesProcessing": "画像を処理中…",
  "chat.composer.send.stopping": "このターンを停止中です。メッセージは一時保管に追加されます",
  "chat.composer.send.queueHint": "一時保管に追加し、このターン終了後に自動送信",
  "chat.composer.send.send": "送信",
  "chat.composer.send.queueAria": "キューに追加",
  "chat.composer.send.sendAria": "メッセージを送信",
  "chat.composer.send.queue": "キュー",
  "chat.composer.stop.waitingPrevious": "前のターンの終了を待機中",
  "chat.composer.stop.title": "このターンの実行を停止（一時保管は一時停止）",
  "chat.composer.stop.aria": "実行を停止",
  "chat.composer.stop.stopping": "停止中…",
  "chat.composer.stop.stop": "停止",

  // ---------------------------------------------------------------------------
  // スクロール
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "一番下に戻る",

  // ---------------------------------------------------------------------------
  // コンテキスト使用量
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue": "コンテキスト使用量 {{percent}}%（{{used}} / {{max}} tokens）",
  "chat.context.ariaLabel": "コンテキストウィンドウの使用量",
  "chat.context.title": "コンテキスト {{used}} / {{max}} tokens（{{percent}}%）",
  "chat.context.startNewSession": "新しいセッションの作成を推奨",
  "chat.context.window": "コンテキストウィンドウ",
  "chat.context.turn": "今回",
  "chat.context.inputValue": "{{tokens}} 入力",
  "chat.context.cacheValue": "{{tokens}} キャッシュ",
  "chat.context.sessionTotal": "セッション累計",
  "chat.context.sessionTotalValue": "{{tokens}} tokens · {{turns}} ターン",
  "chat.context.cost": "費用",

  // ---------------------------------------------------------------------------
  // デジタル社員セレクター
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "デジタル社員",
  "chat.employee.loading": "メンバー",
  "chat.employee.removed": "削除済みメンバー",
  "chat.selector.runningSwitchHint": "このターンは実行中です。切り替えは次のターンから反映されます",
  "chat.selector.navHint": "↑↓ で選択",

  // ---------------------------------------------------------------------------
  // @ / # 参照ポップアップ
  // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "ファイル",
  "chat.mention.category.file.description": "ワークスペース内のファイル、または本機から選択",
  "chat.mention.category.session.label": "セッション",
  "chat.mention.category.session.description": "別のセッションの会話全体を参照",
  "chat.mention.category.tool.label": "ツール",
  "chat.mention.category.tool.description": "接続済みの MCP サービス",
  "chat.mention.category.skill.label": "スキル",
  "chat.mention.category.skill.description": "インストール済みの skill スキル",
  "chat.mention.category.prompt.label": "プロンプト",
  "chat.mention.category.prompt.description": "よく使うプロンプトテンプレート",
  "chat.mention.category.knowledge.label": "ナレッジベース",
  "chat.mention.category.knowledge.description": "ローカルのナレッジベース資料",
  "chat.mention.session.dateTime": "{{month}}月{{day}}日 {{time}}",
  "chat.mention.session.detail": "{{count}} 件 · {{time}}",
  "chat.mention.defaultAliasAssistant": "アシスタント",
  "chat.mention.defaultAliasDefault": "デフォルト",
  "chat.mention.action.pickExternalFiles": "外部ファイルを参照",
  "chat.mention.action.pickExternalFilesDetail": "本機から選択（複数選択可）",
  "chat.mention.untitledSession": "無題のセッション",
  "chat.mention.mcpFallbackDetail": "MCP サービス",
  "chat.mention.prompt.useMcp": "MCP サービス「{{name}}」のツールを使用してください。",
  "chat.mention.prompt.useSkill": "スキル「{{name}}」を使用してください。",
  "chat.mention.prompt.useKnowledge":
    "ナレッジベース「{{name}}」（ディレクトリ：{{path}}）を参照してください。",
  "chat.mention.prompt.useSession":
    "別のセッションの元の記録ファイル（JSONL）を読み込み、今回の会話のコンテキストとして使用してください：@{{path}}",
  "chat.mention.knowledgeDetail": "{{count}} 個のファイル · {{path}}",
  "chat.mention.empty.employeeFiltered": "一致するデジタル社員がいません",
  "chat.mention.empty.categoryFiltered": "一致する参照タイプがありません",
  "chat.mention.empty.categoryItemFiltered": "一致する{{label}}がありません",
  "chat.mention.empty.fileLoadFailed": "ファイル一覧の読み込みに失敗しました：{{error}}",
  "chat.mention.empty.noFiles": "ワークスペースに参照できるファイルがありません",
  "chat.mention.empty.bindWorkspace": "ファイルを参照するにはワークスペースを紐づけてください",
  "chat.mention.empty.noSessions": "参照できる他のセッションがありません",
  "chat.mention.empty.noMcp": "接続済みの MCP サービスがまだありません",
  "chat.mention.empty.noSkills": "インストール済みの利用可能なスキルがありません",
  "chat.mention.empty.noPrompts": "プロンプトライブラリは空です",
  "chat.mention.empty.noKnowledge": "ナレッジベースがまだ作成されていません",
  "chat.mention.header.chooseCategory": "参照タイプを選択",
  "chat.mention.header.chooseEntry": "参照項目を選択",
  "chat.mention.error.sessionFileNotFound":
    "このセッションの元の記録ファイルが見つかりません。会話がまだ始まっていないか、削除された可能性があります",
  "chat.mention.backTitle": "1 階層上に戻る",
  "chat.mention.loading": "読み込み中...",

  // ---------------------------------------------------------------------------
  // モデルセレクター
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "Agent 設定の読み込みに失敗しました",
  "chat.model.followDefault": "Agent のデフォルトに従う",
  "chat.model.defaultLabel": "デフォルトモデル",
  "chat.model.sessionTitle": "このセッションのモデル：{{value}}（settings.json には書き戻されません）",
  "chat.model.followDefaultTitle": "Agent のデフォルトモデルに従う",
  "chat.model.followDefaultTitleWithName": "Agent のデフォルトモデルに従う：{{name}}",
  "chat.model.sessionMenuHeader": "このセッションのモデル",
  "chat.model.listHeader": "モデル",
  "chat.effort.panelHeader": "推論レベル",
  "chat.model.error.listFailed": "モデル一覧の取得に失敗しました：{{error}}",
  "chat.model.loadingList": "モデル一覧を取得中…",
  "chat.model.currentNotInList": "現在使用中：{{value}}（利用可能一覧にありません）",
  "chat.model.noModels": "現在のエンドポイントはモデル一覧を返しませんでした",
  "chat.model.modelIdPlaceholder": "モデル ID",
  "chat.model.useCustom": "他のモデル ID を使用…",

  // ---------------------------------------------------------------------------
  // ツール承認
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "…（切り詰め済み）",
  "chat.permissionPrompt.title": "承認が必要です",
  "chat.permissionPrompt.morePending": "他 {{count}} 件",
  "chat.permissionPrompt.hideInput": "引数を閉じる",
  "chat.permissionPrompt.showInput": "引数を表示",
  "chat.permissionPrompt.denyTitle": "今回のツール呼び出しを拒否（Ctrl+Backspace）",
  "chat.permissionPrompt.deny": "拒否",
  "chat.permissionPrompt.allowTitle": "今回のツール呼び出しを許可（Ctrl+Enter）",
  "chat.permissionPrompt.retryAllow": "許可を再試行",
  "chat.permissionPrompt.allow": "許可",
  "chat.permissionPrompt.deliveryError":
    "承認が届きませんでした：{{error}}。リクエストは有効なままです。ボタンをクリックして再試行してください。",
  "chat.permissionPrompt.error.notDelivered":
    "承認が届きませんでした：{{message}}。再試行してください",
  "chat.permissionPrompt.denyMessage": "ユーザーが Nova でこのツール呼び出しを拒否しました",
  "chat.permissionPrompt.error.notAccepted": "メインプロセスがこの承認回答を受け付けませんでした",
  "chat.permissionPrompt.askTitle": "回答をお願いします",
  "chat.permissionPrompt.askMultiSelect": "複数選択可",
  "chat.permissionPrompt.askCustom": "その他（自由入力）",
  "chat.permissionPrompt.askCustomPlaceholder": "回答を入力…",
  "chat.permissionPrompt.askSubmit": "回答を送信",
  "chat.permissionPrompt.askSkip": "スキップ",
  "chat.permissionPrompt.askProgress": "{{current}} / {{total}} 問目",
  "chat.permissionPrompt.askAnswered": "回答済み {{index}}",
  "chat.permissionPrompt.askUnanswered": "（未回答）",
  "chat.permissionPrompt.askNext": "次へ",
  "chat.permissionPrompt.askSkipTitle":
    "質問をスキップします（未回答としてモデルに伝えられます）",

  // ---------------------------------------------------------------------------
  // 権限モード
  // ---------------------------------------------------------------------------
  "chat.permission.default.description": "読み取り専用は自動許可、書き込みは先に確認",
  "chat.permission.auto.description": "リスクを自動判定、高リスクは引き続き確認",
  "chat.permission.acceptEdits.description": "ファイル編集は自動承認、その他は確認",
  "chat.permission.plan.description": "読み取り専用の計画、ファイルは変更しません",
  "chat.permission.dontAsk.description": "確認を表示せず、未承認は直接拒否",
  "chat.permission.bypassPermissions.description":
    "すべてのチェックをスキップ、信頼できる環境でのみ使用",
  "chat.permission.customDescription": "カスタムモード",
  "chat.permission.default.label": "デフォルト",
  "chat.permission.auto.label": "自動",
  "chat.permission.acceptEdits.label": "編集を許可",
  "chat.permission.plan.label": "計画",
  "chat.permission.dontAsk.label": "確認しない",
  "chat.permission.bypassPermissions.label": "すべてのチェックをスキップ",
  "chat.permission.customLabel": "カスタムモード",
  "chat.permission.bypassConfirmTitle": "「すべてのチェックをスキップ」に切り替えますか？",
  "chat.permission.bypassConfirmMessage": "このモードではツール呼び出しの確認が行われず、Agent がファイルを直接変更したりコマンドを実行したりできます。信頼できる環境でのみ使用してください。",
  "chat.permission.bypassConfirmLabel": "それでも切り替える",
  "chat.permission.runningSwitchHint":
    "このターンは実行中です。権限の切り替えは次のターンから反映されます",
 "chat.permission.currentTitle": "現在の権限：{{label}} · {{description}}",
 "chat.effort.default.label": "デフォルト",
 "chat.effort.default.description": "Agent 設定のデフォルト推論レベルに従う",
 "chat.effort.low.label": "低",
 "chat.effort.low.description": "高速応答、簡単なタスク向け",
 "chat.effort.medium.label": "中",
 "chat.effort.medium.description": "速度と深さのバランス",
 "chat.effort.high.label": "高",
 "chat.effort.high.description": "複雑なタスク向けの深い推論",
 "chat.effort.xhigh.label": "極高",
 "chat.effort.xhigh.description": "より深い推論、時間がかかる",
 "chat.effort.max.label": "最高",
 "chat.effort.max.description": "最大推論強度、最も時間がかかる",
 "chat.effort.customDescription": "カスタムレベル",
  "chat.permission.sessionModeHeader": "このセッションの権限モード",
  "chat.permission.newSessionModeHeader":
    "新しいセッションの権限モード（今後の新しいセッションにも適用）",

  // ---------------------------------------------------------------------------
  // ワークスペースの紐づけ
  // ---------------------------------------------------------------------------
  "chat.project.titleWithCwd":
    "作業ディレクトリ：{{cwd}}（切り替えると AI コンテキストがリセットされます）",
  "chat.project.titleNoProject": "このセッションのワークスペースを指定（任意）",
  "chat.project.placeholder": "ワークスペースを指定",
  "chat.workspace.emptyHint":
    "ワークスペースがまだありません。先に「ワークスペース」ページでローカルディレクトリを登録してください。",
  "chat.workspace.defaultName": "ワークスペースを使用しない",
  "chat.workspace.defaultDetail": "デフォルトディレクトリで実行",
  "chat.workspace.manage": "ワークスペースを管理…",
  "chat.workspace.manageDetail": "ワークスペースの追加 / 削除",
  "chat.workspace.header": "ワークスペースを選択",
  "chat.workspace.searchPlaceholder": "ワークスペースを検索",
  "chat.workspace.noMatches": "一致するワークスペースがありません",

  // ---------------------------------------------------------------------------
  // 質問ナビゲーション
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "質問ナビゲーション",
  "chat.questionNav.backToStart": "会話の先頭に戻る",
  "chat.questionNav.questionTitle": "{{index}} 番目の質問",
  "chat.questionNav.jumpToQuestion": "{{index}} 番目の質問へ移動",
  "chat.questionNav.scrollToLatest": "最新のメッセージへスクロール",

  // ---------------------------------------------------------------------------
  // セッション一覧
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{year}}年{{month}}月{{day}}日",
  "chat.session.date.withoutYear": "{{month}}月{{day}}日",
  "chat.session.defaultTitle": "新しいセッション",
  "chat.session.group.pinned": "ピン留め",
  "chat.session.group.today": "今日",
  "chat.session.group.yesterday": "昨日",
  "chat.session.group.week": "今週",
  "chat.session.group.earlier": "それ以前",
  "chat.session.discardDraftTitle": "未送信の下書きを破棄しますか？",
  "chat.session.discardDraftMessage":
    "新しいセッションを作成すると、現在の入力欄の本文、画像、参照がクリアされます。",
  "chat.session.discardDraftConfirm": "破棄して新規作成",
  "chat.session.batchDeleteTitle": "{{count}} 個のセッションを削除しますか？",
  "chat.session.deleteIrreversible": "この操作は元に戻せません。",
  "chat.session.delete": "削除",
  "chat.session.batchDeleted": "{{count}} 個のセッションを削除しました",
  "chat.session.batchDeleteFailed": "{{count}} 個のセッションの削除に失敗しました。再試行してください",
  "chat.session.exported": "セッションを {{path}} にエクスポートしました",
  "chat.session.selectedCount": "{{selected}} / {{total}} を選択",
  "chat.session.title": "セッション",
  "chat.session.deselectAll": "すべて解除",
  "chat.session.selectAll": "すべて選択",
  "chat.session.deleting": "削除中",
  "chat.session.deleteSelected": "選択した {{count}} 個のセッションを削除",
  "chat.session.exitSelection": "複数選択を終了",
  "chat.session.newSession": "新しいセッション",
  "chat.session.loadFailed": "セッション一覧の読み込みに失敗しました",
  "chat.session.emptyTitle": "セッションがまだありません",
  "chat.session.emptyDescription":
    "右側で直接メッセージを入力して開始できます。ローカルファイルの読み書きが必要な場合は、入力欄の横でワークスペースを選択してください。",
  "chat.session.searchPlaceholder": "セッションタイトルを検索",
  "chat.session.noMatchesTitle": "一致するセッションがありません",
  "chat.session.noMatchesDescription": "タイトルに「{{query}}」を含むセッションはありません。",
  "chat.session.clearSearch": "検索をクリア",
  "chat.session.expandGroup": "{{label}}を展開",
  "chat.session.collapseGroup": "{{label}}を折りたたむ",
  "chat.session.pendingPermissionBadge": "{{count}} 件承認待ち",
  "chat.session.runningBadge": "{{count}} 件実行中",
  "chat.session.deleteTitle": "セッション「{{title}}」を削除しますか？",
  "chat.session.renameInputAria": "セッションタイトル",
  "chat.session.confirmRenameAria": "名前の変更を確定",
  "chat.session.messageCount": "{{count}} 件",
  "chat.session.waitingPermission": "承認待ち",
  "chat.session.runningLabel": "実行中",
  "chat.session.running": "実行中",
  "chat.session.queuedCount": "{{count}} 件送信待ち",
  "chat.session.unpin": "ピン留めを解除",
  "chat.session.pin": "ピン留め",
  "chat.session.rename": "名前を変更",
  "chat.session.share": "セッションを共有",
  "chat.session.multiSelect": "複数選択",
  "chat.session.deleteSession": "セッションを削除",
  "chat.session.loadingAria": "セッション一覧を読み込み中",
  "chat.session.showMore": "さらに表示（残り {{count}} 件）",

  // ---------------------------------------------------------------------------
  // 思考 / ツールカード
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "思考プロセス",
  "chat.process.title": "プロセス分析",
  "chat.process.running": "分析中",
  "chat.thinking.running": "思考中",
  "chat.tool.collapse": "折りたたむ",
  "chat.tool.expandAll": "すべて展開",
  "chat.tool.copiedFull": "全体をコピーしました",
  "chat.tool.copyFull": "全体をコピー",
  "chat.tool.status.failed": "失敗",
  "chat.tool.status.done": "完了",
  "chat.tool.status.running": "進行中",
  "chat.tool.status.pending": "未完了",
  "chat.tool.fileCount": "{{count}} 個のファイル",
  "chat.tool.input": "入力",
  "chat.tool.error": "エラー",
  "chat.tool.output": "出力",
  "chat.tool.images": "画像",
  "chat.tool.imageAlt": "ツール出力の画像 {{index}}",
  "chat.subagent.title": "委任エージェント",
  "chat.subagent.parallel": "{{count}} 件並列実行",
  "chat.subagent.main": "メインセッション",
  "chat.subagent.detail": "詳細",
  "chat.subagent.detailTitle": "サブエージェントの実行",
  "chat.subagent.status.running": "実行中",
  "chat.subagent.status.completed": "完了",
  "chat.subagent.status.stopped": "停止済み",
  "chat.subagent.status.failed": "失敗",
  "chat.subagent.result": "結果概要",
  "chat.subagent.prompt": "タスク指示",
  "chat.subagent.process": "実行プロセス",
  "chat.subagent.taskType": "サブエージェント種別",
  "chat.subagent.model": "モデル",
  "chat.subagent.agentId": "エージェント ID",
  "chat.subagent.duration": "所要時間",
  "chat.subagent.loadingTranscript": "実行プロセスを読み込み中…",
  "chat.subagent.noTranscript": "実行プロセスの記録はありません",
  "chat.subagent.loadFailed": "実行プロセスの読み込みに失敗しました",
  "chat.subagent.seconds": "{{count}} 秒",
  "chat.subagent.minutes": "{{minutes}} 分 {{seconds}} 秒",
  "chat.toolDiff.changedFallback": "変更",
  "chat.toolDiff.hiddenLines": "… {{count}} 行を折りたたみ済み",

  // ---------------------------------------------------------------------------
  // 画像添付
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "クリップボードの画像",
  "chat.image.error.readNamed": "画像「{{name}}」を読み込めません",
  "chat.image.error.encodeFailed": "画像のエンコードに失敗しました",
  "chat.image.error.readFailed": "画像の読み込みに失敗しました",
  "chat.image.error.unsupportedType": "PNG / JPEG / WebP / GIF 画像のみ対応しています",
  "chat.image.error.invalidDimensions": "画像のサイズが異常なため送信できません",
  "chat.image.error.canvasUnsupported": "この環境では画像処理に対応していません",
  "chat.image.error.tooLarge": "画像が大きすぎます。圧縮してから送信してください",

  // ---------------------------------------------------------------------------
  // メインプロセスのセッション IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "モデル ID が不正です",
  "chat.session.error.unknownAgent": "不明な Agent：{{agentId}}",
  "chat.session.error.projectNotFound": "プロジェクトが存在しません",
  "chat.session.error.titleEmpty": "セッションタイトルは空にできません",
  "chat.session.error.titleTooLong": "セッションタイトルは 120 文字を超えられません",
  "chat.session.error.sessionNotFound": "セッションが存在しません",
  "chat.session.error.nothingToExport": "このセッションにはエクスポートできる内容がまだありません",
  "chat.session.error.cannotSetPermissionMode":
    "ワークフロー / Issueセッションでは権限モードを変更できません",
  "chat.session.error.issueCannotSetPermissionMode":
    "Issue セッションでは権限モードを変更できません",
  "chat.session.error.permissionModeEmpty": "権限モードは空にできません",
  "chat.session.error.permissionModeInvalid": "権限モードが不正です",
  "chat.session.error.cannotSetModel": "ワークフロー / Issueセッションではモデルを変更できません",
  "chat.session.error.issueCannotSetModel":
    "Issue セッションではモデルを変更できません",
  "chat.session.error.invalidEffortLevel": "無効な推論レベル：{{value}}",
  "chat.session.error.cannotSetEffort": "ワークフロー / Issue セッションでは推論レベルを変更できません",
  "chat.session.error.issueCannotSetEffort": "Issue セッションでは推論レベルを変更できません",
  "chat.session.error.cannotSwitchWorkspace":
    "ワークフロー / Issueセッションではワークスペースを切り替えられません",
  "chat.session.error.importHistoryFailed":
    "ワークスペース切り替え前に以前のセッション履歴をインポートできませんでした：{{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "セッションが実行中です。停止してからワークスペースを切り替えてください",
  "chat.session.marker.switchedWorkspace":
    "ワークスペース「{{name}}」に切り替えました。上記は以前の会話であり、新しいワークスペースのコンテキストには含まれません。",
  "chat.session.marker.unboundWorkspace":
    "ワークスペースの紐づけを解除しました。以降の会話はデフォルトディレクトリを使用します。上記は以前の会話であり、新しいコンテキストには含まれません。",

  // ---------------------------------------------------------------------------
  // 会話ストア
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject":
    "セッションが実行中です。停止してからプロジェクトを切り替えてください",
  "chat.store.toast.workspaceSwitchedQueueCleared":
    "ワークスペースを切り替えました。一時保管のメッセージはクリアされました",
  "chat.store.error.pinFailed": "ピン留め状態の保存に失敗しました。再試行してください",
  "chat.store.error.deleteFailed": "削除に失敗しました。セッションは一覧に残っています",
  "chat.store.error.noAgent":
    "利用可能な Agent が見つかりません。インストールするか、Agent 設定で選択してください",
  "chat.store.error.noRetrySession": "再試行できるセッションがありません",
  "chat.store.error.retryWhileRunning":
    "現在のセッションが実行中です。このターンの終了を待ってから再試行してください",
  "chat.store.error.retryReplyNotFound": "再試行する回答が見つかりません",
  "chat.store.error.retryUserMessageNotFound": "再試行できるユーザーメッセージが見つかりません",
  "chat.store.error.retryImagesUnreadable":
    "元のメッセージ内の画像を再読み込みできません。画像を再添付してから送信してください",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "絵文字",
  "chat.emoji.title": "絵文字",
  "chat.emoji.searchPlaceholder": "絵文字を検索",
  "chat.emoji.empty": "一致する絵文字がありません",
  "chat.emoji.category.smileys": "顔",
  "chat.emoji.category.gestures": "ジェスチャー",
  "chat.emoji.category.symbols": "ハートと記号",
  "chat.emoji.category.nature": "動物と自然",
  "chat.emoji.category.foods": "食べ物と飲み物",
  "chat.emoji.category.activity": "アクティビティ",
  "chat.emoji.category.objects": "物",
  "chat.mention.button": "メンバーをメンション",
  "chat.mention.referenceButton": "コンテンツを参照",
};
