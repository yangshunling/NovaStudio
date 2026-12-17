<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="最新バージョン" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="プラットフォーム: Windows、macOS、Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="ライセンス: MIT" />
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron: 31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React: 18" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ko.md">한국어</a> · <b>日本語</b> · <a href="README.es.md">Español</a> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Nova Studio をダウンロード</ins></a></h3>

<p align="center">v1.0.0 · Windows x64 · macOS（Intel / Apple Silicon）· Linux（AppImage / deb）</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Nova Studio ブランドカバー：ひとつのウィンドウで AI デジタルチーム全体を管理" width="100%" /></a>
</p>

<p align="center">
  <strong>ローカルファーストの AI デジタルチーム・ワークベンチ。</strong><br>
  一度きりの会話を、再利用できる役割、オーケストレーションできるワークフロー、追跡できる成果物へと蓄積します。
</p>

<p align="center">
  <a href="#session">セッションワークスペース</a> · <a href="#workflow">ワークフロー</a> · <a href="#employees">デジタル社員</a> · <a href="#assets">アセット</a> · <a href="#workspace">ワークスペース</a> · <a href="#usage">使用量統計</a> · <a href="#local-first">ローカルファースト</a>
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

<a name="workflow"></a>

## 02 · ワークフロー

ノードはデジタル社員を参照し、接続線が順序を決めます。分岐は並列実行され、合流点でまとまり、各ステップの結果と成果物は保存されます。

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="ワークフローキャンバス：要件明確化、アーキテクチャ方針、フロントエンド/バックエンドの並列実装、コードレビュー、回帰テスト" width="100%"></a></p>

<p align="center"><sub>要件明確化 → アーキテクチャ方針 → フロントエンド / バックエンド並列実装 → コードレビュー → 回帰テスト → 終了</sub></p>

- ビジュアルキャンバス：ドラッグ、ズーム、自動レイアウト、元に戻す/やり直し。
- 並列分岐、合流、失敗処理に対応します。
- 人手レビューのゲートに対応し、修正後に続行できます。
- キャンバス内デバッグと、実行記録・成果物の追跡に対応します。

<a name="employees"></a>

## 03 · デジタル社員

ペルソナ、責務、利用可能な能力を一度定義すれば、どこでも再利用できます。

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="デジタル社員カード：アバター、役職、責務、紐づけた MCP、Skill、ナレッジベース" width="100%"></a></p>

<p align="center"><sub>アーキテクト · プロダクトマネージャー · 要件アナリスト · フロントエンド / バックエンドエンジニア · テストエンジニア · データアナリスト · コードレビュアー</sub></p>

- セッションで `@` を使い、そのターンの回答者を指定します。
- ワークフローのノードはデジタル社員を直接参照するため、重複設定はありません。
- 社員に MCP、Skill、ナレッジベースを紐づけ、ワンクリックで有効化・無効化できます。

<a name="assets"></a>

## 04 · アセット

Skill、MCP、ナレッジベース、プロンプトを再利用可能なアセットとして蓄積し、必要に応じてデジタル社員に紐づけます。

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="MCP サービスカード：transport、アドレス、説明、サービスを参照している社員数" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE を一元管理</sub></p>

- MCP：stdio / HTTP / SSE の 3 種類のサービスを一箇所で管理します。
- Skill：グローバルスキルの作成・編集・削除。
- ナレッジベース：Markdown 資料をディレクトリ別に管理し、必要に応じて検索してコンテキストに注入します。
- プロンプト：よく使う指示を保存し、入力欄で `#` から参照します。

<a name="workspace"></a>

## 05 · ワークスペース

Nova を離れることなく、右側にファイルツリー、Git ステータス、ターミナルを常駐させます。

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="ワークスペース：変更一覧、diff、ブランチ、コミット" width="100%"></a></p>

<p align="center"><sub>変更一覧 · diff · ブランチとコミットを同じコンソールで</sub></p>

- ファイルツリーは常駐し、必要に応じて展開、プレビューは読み取り専用です。
- 変更一覧、diff、ブランチ切り替え、コミットを同じコンソールで行えます。
- ターミナルは会話と並んで表示され、Nova を離れる必要はありません。

<a name="usage"></a>

## 06 · 使用量統計

すべての会話、ワークフロー、自動化の実行がローカルの使用量ログに記録され、トークン消費と費用がひと目でわかります。

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="使用量統計：概要指標、トークン消費の積み上げグラフ、トークン構成、時間帯ヒートマップ、セッション Top ランキング" width="100%"></a></p>

<p align="center"><sub>期間概要 · トークンの推移と構成 · 時間帯ヒートマップ · セッション Top ランキング</sub></p>

- 期間概要：総消費、費用、会話ターン数、1 ターン平均、アクティブセッション、日平均、ピーク、キャッシュ読み込み比率を、今日 / 直近 7 日 / 直近 30 日 / 直近 90 日 / すべてで切り替え。今日は時間別、90 日は週別、それ以外は日別に集計します。
- 推移と構成：トークン種別（入力 / キャッシュ書き込み / キャッシュ読み込み / 出力）で積み上げ表示し、グラフと表を切り替え可能。任意の時間枠をクリックすると内訳が開き、キャッシュヒット率も確認できます。
- 多次元分析：7 × 24 の時間帯ヒートマップ、セッション Top ランキング、および出所（会話 / ワークフロー / 自動化）・デジタル社員・モデル・ワークスペース別の分布ランキング。
- フィルターとエクスポート：出所・デジタル社員・モデルで全カードを絞り込み、フィルター条件を含む Excel 明細をワンクリックで出力できます。
- 費用は CLI の報告値を優先し、未報告の場合はモデル単価から推定して推定値として表示します。

<a name="local-first"></a>

## ローカルファースト

あなたのコード、資料、会話履歴は Nova のクラウドサービスには保存されません。すべての状態はあなた自身のマシンに残ります。

Nova のクラウドアカウント、モデルホスティング、ナレッジベースのベクトル化、複数人コラボレーション、権限システムは行いません——単一マシン、単一ユーザー、ローカルファースト。

<a name="quick-start"></a>

## クイックスタート

### インストールして使う

1. **Nova Studio をインストール** — [Releases](https://github.com/yangshunling/NovaStudio/releases) からお使いのプラットフォーム向けのインストーラーをダウンロードするか、下記の手順でソースから実行します。
   - **Windows**: `NovaStudio-<version>-win-x64.exe`
   - **macOS**: `NovaStudio-<version>-mac-x64.dmg`（Intel）または `NovaStudio-<version>-mac-arm64.dmg`（Apple Silicon）
   - **Linux**: `NovaStudio-<version>-linux-x86_64.AppImage` または `NovaStudio-<version>-linux-amd64.deb`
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

製品の位置づけ、アーキテクチャの意思決定、実装の詳細を網羅する 26 本のエンジニアリングドキュメントです。

| グループ | ドキュメント |
|---|---|
| 製品とデザイン | [製品ポジショニングと機能全景](../design/00-产品定位与功能全景.md) · [ページとインタラクション仕様](../design/01-页面与交互规格.md) · [デザインシステムとスキン](../design/02-设计系统与皮肤.md) |
| アーキテクチャと基盤 | [技術スタックとプロジェクト構成](../design/03-技术栈与工程结构.md) · [システムアーキテクチャと主要な意思決定](../design/04-系统架构与关键决策.md) · [データモデルとデータベース](../design/05-数据模型与数据库.md) · [IPC 契約リファレンス](../design/06-IPC契约参考.md) · [フロントエンドアーキテクチャと状態管理](../design/07-前端架构与状态管理.md) · [Agent ランタイム抽象](../design/08-Agent运行时抽象.md) · [Claude Code アダプター層](../design/09-Claude-Code适配层.md) |
| 個人の仕事 | [セッションとチャットのサブシステム](../design/10-会话与聊天子系统.md) · [ToDo、プロンプト、週報](../design/11-待办提示词与周报.md) |
| ワークスペースとエンジニアリング | [ワークスペース：ファイル、Git、ターミナル](../design/12-工作区-文件-Git-终端.md) · [グラフモデルと検証](../design/13-工作流-图模型与校验.md) · [スケジューリングと実行](../design/14-工作流-调度与执行.md) · [レビュー、再開、成果物](../design/15-工作流-审核续跑与产物.md) · [タスクセンターとトリガー](../design/16-任务中心与触发器.md) · [デジタル社員と能力バインディング](../design/17-数字员工与能力绑定.md) |
| 能力アセット | [MCP サービス管理](../design/18-MCP服务管理.md) · [Skill スキル管理](../design/19-Skill技能管理.md) · [ナレッジベースと全文検索](../design/20-知识库与全文检索.md) |
| ランタイムと設定 | [Agent メモリシステム](../design/21-Agent记忆系统.md) · [設定と Agent 構成](../design/22-设置与Agent配置.md) |
| エンジニアリング保証 | [セキュリティとデータ分離](../design/23-安全与数据隔离.md) · [ビルド、パッケージ、リリース、更新](../design/24-构建打包发布与更新.md) · [テストと品質保証](../design/25-测试与质量保障.md) |

## ロードマップ

> Nova Studio は v1.0.0 をリリース済みです。「次に」は探索中の方向性であり、リリースを約束するものではありません。

### 完了

- **セッション**：マルチセッションの並行ワークベンチ。ストリーミング出力、ツール許可、画像、履歴再生に対応。
- **ワークフロー**：ビジュアル編集、並列分岐、人手レビュー、複数インスタンスの実行、再開。
- **デジタル社員**：再利用可能なペルソナに、MCP、Skill、ナレッジベースを紐付け。
- **アセット**：MCP、Skill、ナレッジベース、プロンプトの一元管理。
- **自動化**：トリガー、タスクボード、ToDo、週報。
- **ワークスペース**：ファイル編集、Git、ターミナル。
- **グローバルメモリ**：メモリ管理画面でプロジェクト横断の共通な好みを管理し、チャットのターンがキーワードに一致すると自動アーカイブ、セッション単位のスナップショットとしてシステムプロンプトへ注入。
- **可観測性**：ローカル使用量台帳、統計、Excel エクスポート。
- **提供**：Windows / macOS / Linux パッケージ、CI リリース、アップデート確認。
- **国際化**：クライアント UI が簡体字/繁体字中国語、英語、韓国語、日本語、スペイン語、ロシア語の 7 言語切り替えに対応。

### 次に

- **社員の記憶**：セッションをまたいでプロジェクトの背景と好みを記憶。
- **AI チーム**：複数の社員が役割分担し相互レビューで協働。
- **インテリジェント組織**：チーム構成と割り当てルールで定型作業を自動化。

## コミュニティとサポート

- **WeChat**：QR コードをスキャンして作者の WeChat を追加し、問題の報告や使用感の共有をお願いします。

  <img src="../../resources/preview/wechat-qr.png" alt="作者の WeChat QR コード" width="160" />

- **フィードバックとアイデア**：使用中に問題が発生した、または機能の提案がありますか？[Issue を送信](https://github.com/yangshunling/NovaStudio/issues)をお待ちしています。
- **応援**：このリポジトリに [Star](https://github.com/yangshunling/NovaStudio) を付け、今後のアップデートをフォローしてください。

## ライセンス

Nova Studio は自由かつオープンソースのソフトウェアで、[MIT ライセンス](../../LICENSE) に従います。
