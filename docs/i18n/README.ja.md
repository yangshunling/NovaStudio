<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="最新バージョン" /></a>
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron: 31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React: 18" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="プラットフォーム: Windows、macOS、Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="ライセンス: MIT" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ko.md">한국어</a> · <b>日本語</b> · <a href="README.es.md">Español</a> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Nova Studio をダウンロード</ins></a></h3>

<p align="center">Windows x64 · macOS（Intel / Apple Silicon）· Linux（AppImage / deb）</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Nova Studio ブランドカバー：ひとつのウィンドウで AI デジタルチーム全体を管理" width="100%" /></a>
</p>

<p align="center">
  <strong>ローカルファーストの AI デジタルチーム・ワークベンチ。</strong><br>
  一度きりの会話を、再利用できる役割、オーケストレーションできるワークフロー、追跡できる成果物へと蓄積します。
</p>

<p align="center">
  <a href="#session">セッションワークスペース</a> · <a href="#teams">デジタルチーム</a> · <a href="#workflow">ワークフロー</a> · <a href="#employees">デジタル社員</a> · <a href="#assets">アセット</a> · <a href="#workspace">ワークスペース</a> · <a href="#usage">使用量統計</a> · <a href="#memory">メモリ管理</a> · <a href="#local-first">ローカルファースト</a>
</p>

---

<a name="session"></a>

## 01 · セッションワークスペース

複数セッションを並列実行し、履歴はそのまま保存され、再起動後も再生できます。

<p align="center"><a href="../../resources/preview/Nova夜.png"><img src="../../resources/preview/Nova夜.png" alt="セッションワークスペース：左にセッション一覧、中央に会話とツール呼び出し、右にファイルツリーと Git" width="100%"></a></p>

<p align="center"><sub>並列セッション · 思考プロセスとツール呼び出しを展開可能 · 右側にファイルツリー、Git、ターミナル</sub></p>

- 思考プロセス、ツール呼び出し、回答をストリーミング表示します。
- Markdown、表、コードハイライトに対応します。
- セッション単位の権限モードとツール承認に対応します。
- 画像の貼り付け、ドラッグ、選択に対応します。

<a name="teams"></a>

## 02 · デジタルチーム

デジタル社員をグループに集め、グループチャットのようにチーム全体へ依頼を渡すと、割り当て・引き継ぎ・まとめが自動で進みます。

<p align="center"><a href="../../resources/preview/数字团队.png"><img src="../../resources/preview/数字团队.png" alt="デジタルチーム：左にチーム一覧、中央に @ 割り当て付きのグループチャット、右にワークスペースのファイル" width="100%"></a></p>

<p align="center"><sub>調整役が割り当て · メンバーが順にリレー · コンテキストとワークスペースを共有</sub></p>

- 汎用アシスタントが調整役として、まず依頼を最適なメンバーに照らし合わせて `@` で割り当て、メンバーの完了後は自動で引き継ぎ、次のステップを依頼するか、すべて完了したらまとめて報告します。
- 入力欄でメンバーを直接 `@` して先に処理させることもでき、完了後は同じく汎用アシスタントが引き継いで締めくくります。
- グループ内のメンバーは同じ会話コンテキストを共有し、それぞれの役割・スキル・ツール・メモリで作業します。
- メンバーはいつでも追加・削除でき、新メンバーはグループの全履歴をすぐに確認できます。
- 右側でチームのワークスペースのファイル、Git、ターミナルを直接確認できます。

<a name="workflow"></a>

## 03 · ワークフロー

ノードはデジタル社員を参照し、接続線が順序を決めます。分岐は並列実行され、合流点でまとまり、各ステップの結果と成果物は保存されます。

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="ワークフローキャンバス：要件明確化、アーキテクチャ方針、フロントエンド/バックエンドの並列実装、コードレビュー、回帰テスト" width="100%"></a></p>

<p align="center"><sub>要件明確化 → アーキテクチャ方針 → フロントエンド / バックエンド並列実装 → コードレビュー → 回帰テスト → 終了</sub></p>

- ビジュアルキャンバス：ドラッグ、ズーム、自動レイアウト、元に戻す/やり直し。
- 並列分岐、合流、失敗処理に対応します。
- 人手レビューのゲートに対応し、修正後に続行できます。
- キャンバス内デバッグと、実行記録・成果物の追跡に対応します。

<a name="employees"></a>

## 04 · デジタル社員

ペルソナ、責務、利用可能な能力を一度定義すれば、どこでも再利用できます。

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="デジタル社員カード：アバター、役職、責務、紐づけた MCP、Skill、ナレッジベース" width="100%"></a></p>

<p align="center"><sub>アーキテクト · プロダクトマネージャー · 要件アナリスト · フロントエンド / バックエンドエンジニア · テストエンジニア · データアナリスト · コードレビュアー</sub></p>

- セッションで `@` を使い、そのターンの回答者を指定します。
- ワークフローのノードはデジタル社員を直接参照するため、重複設定はありません。
- 社員に MCP、Skill、ナレッジベースを紐づけ、ワンクリックで有効化・無効化できます。

<a name="assets"></a>

## 05 · アセット

Skill、MCP、ナレッジベース、プロンプトを再利用可能なアセットとして蓄積し、必要に応じてデジタル社員に紐づけます。

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="MCP サービスカード：transport、アドレス、説明、サービスを参照している社員数" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE を一元管理</sub></p>

- MCP：stdio / HTTP / SSE の 3 種類のサービスを一箇所で管理します。
- Skill：グローバルスキルの作成・編集・削除。
- ナレッジベース：Markdown 資料をディレクトリ別に管理し、必要に応じて検索してコンテキストに注入します。
- プロンプト：よく使う指示を保存し、入力欄で `@` から参照します。

<a name="workspace"></a>

## 06 · ワークスペース

Nova を離れることなく、右側にファイルツリー、Git ステータス、ターミナルを常駐させます。

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="ワークスペース：変更一覧、diff、ブランチ、コミット" width="100%"></a></p>

<p align="center"><sub>変更一覧 · diff · ブランチとコミットを同じコンソールで</sub></p>

- ファイルツリーは常駐し、必要に応じて展開、プレビューは読み取り専用です。
- 変更一覧、diff、ブランチ切り替え、コミットを同じコンソールで行えます。
- ターミナルは会話と並んで表示され、Nova を離れる必要はありません。

<a name="usage"></a>

## 07 · 使用量統計

すべての会話、ワークフロー、自動化の実行がローカルの使用量ログに記録されます。

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="使用量統計：概要指標、トークン消費の積み上げグラフ、トークン構成、時間帯ヒートマップ、セッション Top ランキング" width="100%"></a></p>

<p align="center"><sub>期間概要 · トークンの推移と構成 · 時間帯ヒートマップ · セッション Top ランキング</sub></p>

- 期間概要：トークン数、費用、ターン数、キャッシュ読み込み比率を、今日 / 直近 7 日 / 直近 30 日 / 直近 90 日 / すべてで切り替え。
- 推移と構成：トークン種別の積み上げグラフ。表形式への切り替えとクリックでの内訳表示に対応。
- 多次元分析：時間帯ヒートマップ、セッション Top ランキング、出所・デジタル社員・モデル・ワークスペース別のランキング。
- フィルターとエクスポート：出所・デジタル社員・モデルで絞り込み、Excel 明細をワンクリックで出力。
- 費用は CLI の報告値を優先し、未報告時はモデル単価から推定。

<a name="memory"></a>

## 08 · メモリ管理

グローバル・プロジェクト・従業員の 3 種類のメモリを 1 か所で管理。会話から自動で抽出し、スコープ別に絞り込み、新しいセッションに自動で注入します。

<p align="center"><a href="../../resources/preview/记忆管理.png"><img src="../../resources/preview/记忆管理.png" alt="メモリ管理の概要：グローバル・プロジェクト・従業員のメモリカードと最近更新されたメモリ" width="100%"></a></p>

<p align="center"><sub>概要 · グローバル / プロジェクト / 従業員の件数 · 最近更新されたメモリ</sub></p>

- 3 つのスコープ：グローバルのユーザー好み、プロジェクトごとのワークスペース知識、デジタル社員ごとの作業規約。
- 1 ターン 1 回のアーカイブ：まずモデルがスコープを判定して要約し、ホストが検証・スコープ間の重複排除を行って書き込みます。
- 検索と絞り込み：プロジェクトメモリはワークスペース + カテゴリ、従業員メモリは従業員 + カテゴリ、グローバルメモリはカテゴリで絞り込み可能。
- カードは 1 行表示・ピン留め優先。ピン留め、編集、削除、任意のスコープへの新規作成に対応。
- 注入の優先順位：プロジェクト > 従業員 > グローバル。予算とセッションスナップショットはそれぞれ独立。

<a name="local-first"></a>

## ローカルファースト

あなたのコード、資料、会話履歴は Nova のクラウドサービスには保存されません。すべての状態はあなた自身のマシンに残ります。

Nova のクラウドアカウント、モデルホスティング、ナレッジベースのベクトル化、複数人コラボレーション、権限システムは行いません——単一マシン、単一ユーザー、ローカルファースト。

<a name="quick-start"></a>

## クイックスタート

### インストールして使う

1. **Nova Studio をインストール** — [Releases](https://github.com/yangshunling/NovaStudio/releases) からお使いのプラットフォーム向けのインストーラーをダウンロードするか、下記の手順でソースから実行します。
2. **Nova Studio を起動** — ローカルの Claude Code を自動検出します。
3. **Claude Code をインストール** — 未検出の場合は、ワンクリックインストールをクリックします。
4. **セッションを開始** — すぐに会話を始め、ファイルアクセスが必要になったらワークスペースを紐づけます。
5. **社員を作成** — ペルソナと責務を入力し、MCP、Skill、ナレッジベースを選択します。
6. **ワークフローを組む** — キャンバスにノードをドラッグし、並列とレビューを設定して「デバッグ」をクリックします。

### ソースから実行

Node.js 22+、npm 9+ が必要です。パッケージングスクリプトは Windows / macOS / Linux に対応しています。`v*` タグをプッシュすると GitHub Actions が 3 プラットフォームをビルドして公開します。

```bash
npm install           # 依存関係をインストール
npm run dev           # 開発モード：ホットリロードウィンドウ
npm run build         # out/ へビルド
npm run package:win   # Windows インストーラーを release/ へパッケージ
npm run package:mac   # macOS の dmg / zip を release/ へパッケージ
npm run package:linux # Linux の AppImage / deb を release/ へパッケージ
```

<a name="docs"></a>

## ドキュメント

製品の位置づけ、アーキテクチャの意思決定、実装の詳細を網羅する 27 本のエンジニアリングドキュメントです。

| カテゴリ | ドキュメント |
|---|---|
| 製品とデザイン | [製品ポジショニングと機能全景](../design/00-产品定位与功能全景.md) · [ページとインタラクション仕様](../design/01-页面与交互规格.md) · [デザインシステムとスキン](../design/02-设计系统与皮肤.md) |
| アーキテクチャ基盤 | [技術スタックとプロジェクト構成](../design/03-技术栈与工程结构.md) · [システムアーキテクチャと主要な意思決定](../design/04-系统架构与关键决策.md) |
| データと IPC | [データモデルとデータベース](../design/05-数据模型与数据库.md) · [IPC 契約リファレンス](../design/06-IPC契约参考.md) |
| フロントエンドとランタイム | [フロントエンドアーキテクチャと状態管理](../design/07-前端架构与状态管理.md) · [Agent ランタイム抽象](../design/08-Agent运行时抽象.md) · [Claude Code アダプター層](../design/09-Claude-Code适配层.md) |
| セッションとチーム | [セッションとチャットのサブシステム](../design/10-会话与聊天子系统.md) · [ToDo、プロンプト、週報](../design/11-待办提示词与周报.md) · [AI チーム：グループコラボレーション](../design/26-AI团队-群组协作.md) |
| ワークスペースとタスク | [ワークスペース：ファイル、Git、ターミナル](../design/12-工作区-文件-Git-终端.md) · [タスクセンターとトリガー](../design/16-任务中心与触发器.md) |
| ワークフロー | [グラフモデルと検証](../design/13-工作流-图模型与校验.md) · [スケジューリングと実行](../design/14-工作流-调度与执行.md) · [レビュー、再開、成果物](../design/15-工作流-审核续跑与产物.md) |
| デジタル社員 | [デジタル社員と能力バインディング](../design/17-数字员工与能力绑定.md) |
| 能力アセット | [MCP サービス管理](../design/18-MCP服务管理.md) · [Skill スキル管理](../design/19-Skill技能管理.md) · [ナレッジベースと全文検索](../design/20-知识库与全文检索.md) |
| メモリと設定 | [Agent メモリシステム](../design/21-Agent记忆系统.md) · [設定と Agent 構成](../design/22-设置与Agent配置.md) |
| エンジニアリング保証 | [セキュリティとデータ分離](../design/23-安全与数据隔离.md) · [ビルド、パッケージ、リリース、更新](../design/24-构建打包发布与更新.md) · [テストと品質保証](../design/25-测试与质量保障.md) |

## ロードマップ

> メニュー名はサイドバーと一致しています。「計画中」は探索中の方向性であり、リリースを約束するものではありません。

| メニュー | 説明 | 状態 |
|---|---|---|
| セッション管理 | 複数セッションを並行実行。ストリーミング出力、ツール許可、画像、履歴再生に対応 | ✅ |
| ワークスペース | ファイルツリー、Git の変更、ターミナル | ✅ |
| ToDo | ToDo と週報 | ✅ |
| ワークフロー | ビジュアル編集、並列分岐、人手レビュー、複数インスタンスの実行、再開 | ✅ |
| トリガー | 定時・イベントによるトリガー | ✅ |
| 自動化タスク | 無人実行とタスクボード | ✅ |
| MCP | stdio / HTTP / SSE サービスの一元管理 | ✅ |
| SKILL | グローバルスキルの作成・編集・管理 | ✅ |
| プロンプト | よく使う指示を保存し、入力欄で @ 参照 | ✅ |
| ナレッジベース | フォルダで Markdown 資料を整理し、必要に応じて検索・コンテキスト注入 | ✅ |
| デジタル社員 | 再利用可能なペルソナに MCP、Skill、ナレッジベースを紐付け | ✅ |
| Agent 設定 | ローカル CLI を検出し、接続とモデルを設定 | ✅ |
| メモリ管理 | グローバル・プロジェクト・従業員の 3 階層メモリ：管理画面で編集、会話から自動抽出 | ✅ |
| 使用量統計 | ローカル使用量台帳、多次元統計、Excel エクスポート | ✅ |
| 提供 | Windows / macOS / Linux パッケージ、CI リリース、アップデート確認 | ✅ |
| デジタルチーム | 調整役が割り当て、複数社員が順に協働、コンテキストとワークスペースを共有 | ✅ |
| インテリジェント組織 | チーム構成と割り当てルールで定型作業を自動化 | 計画中 |

## コミュニティとサポート

- **WeChat**：QR コードをスキャンして作者の WeChat を追加し、問題の報告や使用感の共有をお願いします。

  <img src="../../resources/qrcode/wechat-qr.png" alt="作者の WeChat QR コード" width="160" />

- **WeChat 公式アカウント**：プロジェクトの最新情報や AI 開発の記事をフォローできます。

  <img src="../../resources/qrcode/wechat-official-qr.jpg" alt="作者の WeChat 公式アカウント QR コード" width="160" />

- **お問い合わせ**：協業や個別のご相談はこちら：
  - [yang_shunling@163.com](mailto:yang_shunling@163.com)
  - [yangshunling007@gmail.com](mailto:yangshunling007@gmail.com)
- **フィードバックとアイデア**：使用中に問題が発生した、または機能の提案がありますか？[Issue を送信](https://github.com/yangshunling/NovaStudio/issues)をお待ちしています。
- **応援**：このリポジトリに [Star](https://github.com/yangshunling/NovaStudio) を付け、今後のアップデートをフォローしてください。

## ライセンス

Nova Studio は自由かつオープンソースのソフトウェアで、[MIT ライセンス](../../LICENSE) に従います。
