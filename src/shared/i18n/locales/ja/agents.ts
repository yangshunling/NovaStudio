import type { agents as zh } from "../zh-CN/agents.ts";

/** agents namespace dictionary (日本語) */
export const agents: Record<keyof typeof zh, string> = {
  // ページ / 操作
  "agents.page.title": "Agent 設定",
  "agents.unsaved.label": "Agent 設定",
  "agents.action.detect": "Agent を検出",
  "agents.action.discard": "変更を破棄",
  "agents.action.save": "変更を保存",
  "agents.action.refresh": "設定を更新",
  "agents.action.reload": "再読み込み",
  "agents.status.notInstalled": "未インストール",
  "agents.status.detecting": "ローカルの Agent を検出中…",
  "agents.status.loading": "読み込み中…",
  "agents.status.saveFailedRetry": "保存に失敗 · 再試行",
  "agents.status.saving": "保存中…",
  "agents.status.unsaved": "未保存",
  "agents.status.synced": "同期済み",
  "agents.list.installedWithVersion": "インストール済み · {{version}}",
  "agents.list.installed": "インストール済み",
  "agents.list.notInstalled": "未インストール",
  "agents.list.defaultBadge": "既定",

  // 空状態 / 読み込み / エラー
  "agents.empty.title": "Claude Code がまだ検出されていません",
  "agents.empty.desc":
    "インストール後、「Agent を検出」をクリックすると、設定可能な Agent がここに表示されます。",
  "agents.emptyAgent.title": "表示できる Claude Code がありません",
  "agents.emptyAgent.desc": "Claude Code をインストールしてから「Agent を検出」をクリックしてください。",
  "agents.loading.settings": "Claude のローカル設定を読み込み中",
  "agents.error.loadTitle": "設定の読み込みに失敗しました",
  "agents.error.loadDesc": "先に ~/.claude/settings.json を修正してから再試行してください。",

  // セクションナビゲーション
  "agents.section.connection": "接続設定",
  "agents.section.model": "デフォルトモデル",
  "agents.section.permission": "デフォルト権限",
  "agents.section.file": "設定ファイル",
  "agents.section.upgrade": "バージョンアップ",

  // 通知
  "agents.toast.detected": "ローカルの Agent を再検出しました",
  "agents.toast.installCommandCopied": "インストールコマンドをコピーしました",
  "agents.toast.copyFailed": "コピーに失敗しました。コマンドを手動で選択してください",
  "agents.toast.noConfigDir": "この Agent には開けるローカル設定ディレクトリがありません",
  "agents.toast.configDirFailed": "設定ディレクトリが存在しないか、開けません",
  "agents.toast.reloaded": "ローカル設定を再読み込みしました",
  "agents.toast.saved": "設定を保存しました",
  "agents.toast.discarded": "未保存の変更を破棄しました",

  // 確認ダイアログ
  "agents.confirm.reloadTitle": "未保存の変更を破棄しますか？",
  "agents.confirm.reloadMessage":
    "ローカル設定を再読み込みすると、ディスク上の設定で現在の編集内容が上書きされます。",
  "agents.confirm.reloadConfirm": "破棄して再読み込み",
  "agents.confirm.clearTitle": "既存の設定をクリアしますか？",
  "agents.confirm.clearMessage": "以下の既存設定がクリアされます：\n{{items}}",
  "agents.confirm.clearConfirm": "クリアして保存",
  "agents.confirm.clearCancel": "編集に戻る",
  "agents.confirm.discardMessage": "未保存の設定変更は失われます。",
  "agents.confirm.discardConfirm": "変更を破棄",
  "agents.confirm.discardCancel": "編集を続ける",
  "agents.clear.defaultModel": "デフォルトモデル",
  "agents.clear.effortLevel": "推論レベル",

  // モデルドロップダウン
  "agents.view.contextDefault": "デフォルト",
  "agents.view.modelsLoading": "現在の Base URL と API Key でモデル一覧を取得中…",
  "agents.view.modelsError": "モデル一覧の取得に失敗しました：{{error}}",
  "agents.view.modelsHint":
    "モデル一覧は現在の Base URL と API Key から動的に取得されます。カスタムのモデル名を直接入力することもできます。",
  "agents.view.permissionCustomDesc": "設定ファイル内のカスタム値",
  "agents.view.permissionCustomLabel": "{{mode}}（現在）",
  "agents.view.effortCustomLabel": "{{value}} (現在)",

  // 接続設定
  "agents.connection.title": "接続設定",
  "agents.connection.desc": "Claude CLI と Nova が共有する接続先と API Key。ローカルの settings.json に書き込みます。",
  "agents.connection.baseUrlHint":
    "空欄の場合は Anthropic 公式エンドポイントを使用します。サードパーティの互換サービスを使う場合は、そのルート URL を入力してください。",
  "agents.connection.apiKeyHint":
    "公式エンドポイントには ANTHROPIC_API_KEY、カスタムエンドポイントには ANTHROPIC_AUTH_TOKEN を書き込みます。保存時に対応するエンドポイント種別へ自動的に振り分けます。",
  "agents.connection.apiKeyConfigured": "API Key 設定済み",
  "agents.connection.apiKeyMissing": "API Key 未設定",
  "agents.connection.hideKey": "キーを隠す",
  "agents.connection.showKey": "キーを表示",
  "agents.connection.modelPlaceholder": "モデル名を選択または入力",
  "agents.connection.modelAria": "デフォルトモデル名",
  "agents.connection.contextAria": "デフォルトモデルのコンテキスト",

  // デフォルトモデル
  "agents.model.title": "デフォルトモデル",
  "agents.model.desc": "新しいセッションでモデルを選択していない場合に使うデフォルトモデル。",
  "agents.model.fieldLabel": "モデル",
  "agents.model.effortLabel": "推論レベル",
  "agents.model.effortHint": "settings.json の effortLevel に書き込みます。デフォルトはモデル推奨レベルです。",

  // 権限
  "agents.permission.title": "デフォルト権限",
  "agents.permission.desc": "新しいセッションで使うデフォルトの権限モード。",
  "agents.permission.modeLabel": "権限モード",

  // 設定ファイル
  "agents.file.title": "設定ファイル",
  "agents.file.desc": "Claude Code と Nova が共有するローカル設定ファイル。",
  "agents.file.openDir": "フォルダーを開く",
  "agents.file.exists":
    "変更はこのファイルに直接書き戻されます。Claude CLI と Nova は同じ設定を共有します。",
  "agents.file.notCreated":
    "設定ファイルはまだ作成されていません。保存時に自動で生成されます。",

  // バージョンアップ
  "agents.upgrade.title": "バージョンアップ",
  "agents.upgrade.desc": "ローカルの Claude Code のバージョンを確認・更新します。",
  "agents.upgrade.available": "{{version}} にアップグレード可能",
  "agents.upgrade.currentVersion": "現在のバージョン",
  "agents.upgrade.latestVersion": "最新バージョン",
  "agents.upgrade.checking": "確認中…",
  "agents.upgrade.check": "更新を確認",
  "agents.upgrade.upgrade": "最新バージョンにアップグレード",
  "agents.upgrade.dontClose": "アップグレード中は Nova を閉じないでください。",
  "agents.upgrade.inProgress": "アップグレード中…",
  "agents.upgrade.notInstalledStatus":
    "Claude Code が検出されませんでした。インストール後に更新を確認できます。",
  "agents.upgrade.checkingStatus": "最新バージョンを確認中…",
  "agents.upgrade.notCheckedStatus": "最新バージョンはまだ確認していません。",
  "agents.upgrade.foundStatus":
    "新しいバージョン {{latest}} が見つかりました。現在は {{installed}} です。",
  "agents.upgrade.latestStatus": "最新バージョンです（{{version}}）。",
  "agents.upgrade.foundToast":
    "新しいバージョン {{latest}} が見つかりました。現在は {{installed}} です",
  "agents.upgrade.latestToast": "Claude Code は最新バージョンです（{{version}}）",
  "agents.upgrade.upgraded":
    "Claude Code を {{previous}} から {{version}} にアップグレードしました",
  "agents.upgrade.latest": "Claude Code は既に最新バージョンです",
  "agents.upgrade.failed": "アップグレードに失敗しました",
  "agents.upgrade.checkingLog": "Claude Code を確認およびアップグレード中…\n",
  "agents.upgrade.fallbackLog": "\n[フォールバック] npm install -g {{pkg}}@latest\n",

  // ステータスカード
  "agents.statusCard.followDefault": "デフォルトに従う",
  "agents.statusCard.meta": "設定は Claude CLI と共有",
  "agents.statusCard.versionMeta": "バージョン {{version}} · 設定は Claude CLI と共有",
  "agents.statusCard.endpoint": "エンドポイント",
  "agents.statusCard.endpointCustom": "カスタム",
  "agents.statusCard.endpointOfficial": "公式デフォルト",
  "agents.statusCard.configured": "設定済み",
  "agents.statusCard.notConfigured": "未設定",
  "agents.statusCard.defaultModel": "デフォルトモデル",
  "agents.statusCard.permissionMode": "権限モード",
  "agents.statusCard.effortLevel": "推論レベル",
  "agents.statusCard.effortDefault": "デフォルト",

  // インストールガイド
  "agents.install.doneTitle": "{{name}} のインストールが完了しました",
  "agents.install.title": "{{name}} をインストール",
  "agents.install.pendingDetect": "検出待ち",
  "agents.install.notInstalled": "未インストール",
  "agents.install.desc":
    "Nova はローカルの {{name}} コマンドラインで実行します。インストールと検出が完了すると、接続・モデル・権限などの設定が表示されます。",
  "agents.install.installing": "インストール中…",
  "agents.install.reinstall": "再インストール",
  "agents.install.installNow": "今すぐインストール",
  "agents.install.redetect": "再検出",
  "agents.install.step1.title": "コマンドラインをインストール",
  "agents.install.step1.desc": "npm のグローバルインストールを自動実行",
  "agents.install.step2.title": "自動検出",
  "agents.install.step2.desc": "インストール完了後すぐにバージョンを認識",
  "agents.install.step3.title": "モデルとキーを設定",
  "agents.install.step3.desc": "検出に成功した後に設定が表示されます",
  "agents.install.notCompleted": "インストール未完了",
  "agents.install.output": "インストール出力",
  "agents.install.inProgress": "進行中",
  "agents.install.preparing": "インストールを準備中…",
  "agents.install.manualToggle": "またはインストールコマンドを手動で実行",
  "agents.install.copy": "コピー",
  "agents.install.manualHint":
    "ターミナルで実行してから「再検出」をクリックしてください。それでも検出されない場合は、Nova を再起動して PATH を更新してください。",
  "agents.install.docsHint": "{{name}} の公式ドキュメントを参照してインストールしてください。",
  "agents.install.networkHint":
    "インストールにはネットワーク接続が必要です。社内ネットワークに制限がある場合は、「インストールコマンドを手動で実行」を展開してターミナルで完了してください。",
  "agents.install.failed": "インストールに失敗しました",
  "agents.install.successWithVersion": "Claude Code {{version}} のインストールが完了しました",
  "agents.install.success": "Claude Code のインストールが完了しました",
  "agents.install.alreadyInstalled":
    "Claude Code は既にインストールされています。再インストールは不要です。",
  "agents.install.installingLog": "{{pkg}} をインストール中…\n> npm install -g {{pkg}}@latest\n",

  // メインプロセス：エラー / 警告
  "agents.error.processExitCode": "Agent プロセスの終了コード {{code}}",
  "agents.error.startFailed": "起動に失敗しました：{{message}}",
  "agents.error.apiError": "API エラー（{{error}}）",
  "agents.error.apiRequestFailed": "API リクエストに失敗しました",
  "agents.error.agentExecutionFailed": "Agent の実行に失敗しました（{{subtype}}）",
  "agents.error.unsupportedPurpose": "{{name}} は{{purpose}}に対応していません",
  "agents.error.currentAgentUnsupportedPurpose": "現在の Agent は{{purpose}}に対応していません",
  "agents.error.noProviderLoaded":
    "Agent provider が読み込まれていません。src/main/agents/<id>/index.ts を確認してください",
  "agents.error.claudeJsonInvalid":
    "~/.claude.json を解析できないため書き込みを拒否しました。先にこのファイルを修正してから再試行してください",
  "agents.error.generateTimeout": "生成がタイムアウトしました（{{seconds}} 秒）。後でもう一度お試しください",
  "agents.error.claudeExitCode": "Claude プロセスの終了コード {{code}}",
  "agents.error.canceled": "キャンセルされました",
  "agents.error.baseUrlInvalid":
    "Base URL が不正です。完全な http(s) アドレスを入力してください",
  "agents.error.baseUrlProtocol": "Base URL は http / https のみ対応しています",
  "agents.error.effortInvalid": "無効な推論レベル：{{value}}",
  "agents.error.settingsParseFailed": "~/.claude/settings.json を解析できません：{{error}}",
  "agents.error.settingsInvalid":
    "~/.claude/settings.json の形式が正しくないため書き込みを拒否しました",
  "agents.error.unsupportedAgentSettings":
    "現在は Claude Code のローカル設定のみ編集できます（受信：{{agentId}}）",
  "agents.error.modelsInvalidFormat": "モデル一覧のレスポンス形式が不正です",
  "agents.error.modelsMissingData": "モデル一覧のレスポンスに data 配列がありません",
  "agents.error.apiKeyRequired": "モデル一覧を取得する前に API Key を入力してください",
  "agents.error.modelsFetchDetail": "モデル一覧の取得に失敗しました：{{detail}}",
  "agents.error.modelsFetchHttp": "モデル一覧の取得に失敗しました：HTTP {{status}}",
  "agents.error.modelsTimeout":
    "モデル一覧の取得がタイムアウトしました。Base URL にアクセスできるか確認してください",
  "agents.error.registryNoVersion": "registry からバージョン番号が返されませんでした",
  "agents.error.versionNotParsed": "バージョン番号を解析できませんでした",
  "agents.error.latestVersionFetchFailed":
    "最新バージョンを取得できません：{{registryError}}。npm view も失敗しました：{{npmError}}",
  "agents.error.claudeNotInstalled": "Claude Code が検出されませんでした。先にインストールしてください",
  "agents.error.taskInProgress":
    "インストールまたはアップグレードのタスクが進行中です。しばらくお待ちください",
  "agents.error.installTimeout": "インストールがタイムアウトしました。ネットワークを確認して再試行してください",
  "agents.error.npmNotFound":
    "npm が見つかりません。Node.js（npm を含む）をインストールするか、下のコマンドで手動インストールしてください",
  "agents.error.installCommandFailed": "インストールコマンドの実行に失敗しました。詳細は上のログを確認してください",
  "agents.error.installNotDetected":
    "インストールコマンドは実行されましたが、現在のプロセスではまだ claude が見つかりません。Nova を再起動して PATH を更新してから再試行してください",
  "agents.error.upgradeTimeout": "アップグレードがタイムアウトしました。ネットワークを確認して再試行してください",
  "agents.error.upgradeCommandFailed": "アップグレードコマンドの実行に失敗しました。詳細は上のログを確認してください",
  "agents.error.upgradeNoChange": "アップグレードコマンドは実行されましたが、バージョンは変わりませんでした",
  "agents.error.tooManyImages": "1 メッセージあたり最大 {{max}} 枚の画像までです",
  "agents.error.invalidImage": "画像データが不正です",
  "agents.error.imagesTooLarge": "画像の合計サイズが上限（約 20MB）を超えています",
  "agents.error.unsupportedEditSettings":
    "この Agent のローカル設定の編集にはまだ対応していません：{{agentId}}",
  "agents.error.unsupportedListModels":
    "この Agent のモデル一覧の取得にはまだ対応していません：{{agentId}}",
  "agents.error.installUnsupported": "この Agent は Nova からのインストールに対応していません：{{agentId}}",
  "agents.error.upgradeCheckUnsupported": "この Agent はアップグレード確認に対応していません：{{agentId}}",
  "agents.error.upgradeUnsupported": "この Agent はアップグレードに対応していません：{{agentId}}",
  "agents.error.sessionNotFound": "セッションが存在しません：{{sessionId}}",
  "agents.error.employeeNotFound":
    "このセッションで選択したデジタル社員が既に存在しません。社員を再選択してください",
  "agents.error.employeeDisabled":
    "デジタル社員「{{name}}」は無効です。有効にしてからこのセッションを続行してください",
  "agents.error.groupNotFound": "チームが存在しないか削除されています",
  "agents.error.employeeNotInGroup": "そのデジタル社員はこのチームのメンバーではありません。選び直してください",
  "agents.error.prepareRunFailed": "セッションの実行環境の準備に失敗しました：{{error}}",
  "agents.error.runFailed": "実行に失敗しました",
  "agents.error.sessionBusy": "セッションが実行中です。今回の実行の終了を待ってください",
  "agents.error.invalidPermissionDecision": "不正な承認結果です",
  "agents.error.unknownAgent": "不明な Agent：{{agentId}}",
  "agents.error.permissionExpired": "この承認リクエストは無効になっています",
  "agents.error.permissionNotDelivered": "実行が終了したため、承認は届きませんでした",
  "agents.title.imageFallback": "[画像]",
  "agents.permission.runEnded": "実行が終了したため、ツール承認リクエストは無効になりました。",
  "agents.permission.runAborted": "実行が中断されたため、ツール承認リクエストは無効になりました。",
  "agents.permission.noUiAutoDeny":
    "利用可能な承認画面がないため、このツール呼び出しを自動的に拒否しました。",
  "agents.permission.unattendedAutoDeny":
    "この実行は無人です。未承認のツール呼び出しを自動的に拒否しました。",
  "agents.permission.timeoutAutoDeny":
    "手動承認の待機がタイムアウトしたため、このツール呼び出しを自動的に拒否しました。",
  "agents.warning.contextExpired":
    "前回のセッションコンテキストが無効になりました（CLI がそのセッションを見つけられません）。古い参照をクリアしました。次回の送信で新しいコンテキストが開始されます。",
  "agents.runtime.employeeLabel": "社員",
  "agents.runtime.linkCreateFailed": "{{label}} のリンクを作成できません",
  "agents.runtime.linkCreateFailedWarning":
    "{{label}} のリンクを作成できません。関連する機能が利用できない可能性があります。",
  "agents.runtime.sessionProjects": "セッション projects",
  "agents.runtime.globalDir": "グローバル {{name}}",
  "agents.models.unsupportedHelper":
    "apiKeyHelper はローカルスクリプトで Key を提供するため、ページから代わりにモデル一覧をリクエストできません。モデル名は手動で直接入力してください",
  "agents.models.unsupportedEndpoint":
    "このエンドポイントはモデル一覧 API を提供していません（試行：{{tried}}）。モデル名は手動で直接入力してください",

  // メインプロセス：実行設定と呼び出し説明
  "agents.runtimeConfig.configNote":
    "ローカルの Claude Code 設定（ログイン、MCP、Skill、プラグインなど）を直接使用します",
  "agents.runtimeConfig.settingsFile": "設定ファイル",
  "agents.runtimeConfig.defaultModel": "デフォルトモデル",
  "agents.runtimeConfig.defaultModelUnset": "（未設定、CLI のデフォルトを使用）",
  "agents.runtimeConfig.permissionMode": "権限モード",
  "agents.runtimeConfig.effortLevel": "推論レベル",
  "agents.runtimeConfig.effortLevelUnset": "（デフォルト、モデル推奨に従う）",
  "agents.runtimeConfig.officialDefault": "（公式デフォルト）",
  "agents.runtimeConfig.notConfigured": "未設定",
  "agents.runtimeConfig.modelAlias": "モデルエイリアス {{alias}}",
  "agents.runtimeConfig.hostEnv": "ホスト環境変数 {{key}}",
  "agents.runtimeConfig.hidden": "（非表示、長さ {{length}}）",
  "agents.runtimeConfig.readFailed": "設定の読み込みに失敗しました",
  "agents.invocation.stdinStreamJson":
    "タスク入力（stream-json ユーザーメッセージ。内容は「タスク入力」セクションを参照）",
  "agents.invocation.promptViaStdinNote":
    "prompt は stdin で渡され、コマンドライン引数には含まれません（Windows cmd.exe での改行の切り詰めを回避）",
  "agents.invocation.streamInputNote": "--input-format stream-json でユーザーメッセージを渡します",
  "agents.invocation.interactiveNote":
    "今回のターンは対話型ツール承認を有効化：--permission-prompt-tool stdio（制御応答を stdin に書き戻し）",
  "agents.invocation.systemPromptNote":
    "システムプロンプトは一時ファイルに書き込まれ、--append-system-prompt-file で渡されます",
  "agents.invocation.modelFromSession":
    "モデルはセッション設定由来：{{model}}（settings.json には書き戻されません）",
  "agents.invocation.defaultModelNote":
    "--model 未指定：モデルはローカルの Claude settings.json で決まります",
  "agents.invocation.permissionFromSession": "権限モードはセッション単位の設定由来：{{mode}}",
  "agents.invocation.defaultPermissionNote":
    "--permission-mode 未指定：権限はローカルの Claude settings.json で決まります",
  "agents.invocation.effortFromSession": "推論レベルはセッション設定から：{{effort}}（settings.json には書き戻しません）",

  // メインプロセス：設定フィールドラベル

  // 読み取り専用 Agent 情報ページ（ローカル設定は Agent 自身が管理）
  "agents.readonly.versionMeta": "バージョン {{version}}",
  "agents.readonly.localTitle": "ローカル設定",
  "agents.readonly.desc": "{{name}} のモデル・認証情報・権限は自身が管理します。Nova はインストール済みのローカル設定をそのまま利用し、ここでは読み取り専用で表示します。",
  "agents.readonly.configPath": "設定の場所",
  "agents.readonly.configNote": "設定の取得元",
  "agents.readonly.capabilities": "対応機能",
  "agents.readonly.capUnsupported": "未対応",
  "agents.readonly.capResume": "複数ターンの会話",
  "agents.readonly.capSessionCleanup": "セッションのクリーンアップ",
  "agents.readonly.capSkills": "スキル",
  "agents.readonly.capMcp": "MCP サーバー",
  "agents.readonly.none": "なし",
  "agents.readonly.runtimeTitle": "実行時設定のスナップショット",
  "agents.readonly.runtimeDesc": "Nova がこの Agent を駆動する際に実際に使うローカル設定の読み取り専用スナップショット。",
  "agents.readonly.runtimeLoading": "実行時設定を読み込み中…",
  "agents.readonly.runtimeEmpty": "表示できる実行時設定はありません。",
  "agents.readonly.runtimeError": "実行時設定の読み込みに失敗しました：{{error}}",
};
