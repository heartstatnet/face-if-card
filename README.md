# face-if-card

Home Assistant（Lovelace）で、AIアシスタント（Assist / LLM連携エンティティ）や家の状態を **「顔文字（テキストベース）」** で表現するカスタムカードです。  
画像素材ゼロ・単一ファイル・依存関係なしで、壁掛けタブレット（Fully Kiosk Browser等）でも軽量・レトロ・崩れにくく動作します。

## 特徴

- **画像素材ゼロ**: 顔文字と任意の絵文字バッジのみで軽量に動作
- **状態連動 & フレームアニメーション**: `assist_satellite.*` に連動して顔文字・色・CSSアニメーション・コマ送り（口パク等）を自動切替
- **フルスクリーンオーバーレイ（アニメーションなし）**: Bubble Card の PopUp のように画面全体へパッとオーバーレイ表示可能（`active` / `always` / `tap`）
- **状態バッジ**: `status_entities` から右上に絵文字バッジを表示
- **レトロゲーム風メッセージウィンドウ**: `message_entity` の内容を吹き出し表示（空のときも高さ維持でレイアウト崩れなし）
- **レスポンシブ & 等幅フォールバック**: カード幅に合わせてスケーリング。カスタムフォント（例: `PixelMplus10`）の指定に対応
- **ビジュアルエディタ対応**: Home Assistant のカード編集画面から GUI で全オプション（`faces` / `status_entities` を含む）を設定可能
- **標準 `tap_action` 対応**: `hass-action` イベントで Home Assistant 標準のアクション（`more-info`, `navigate`, `perform-action`, `assist` 等）に対応
- **HACS対応 / ビルド不要**: `face-if-card.js` 1ファイルでそのまま動作

## インストール

### HACS（カスタムリポジトリ）

1. Home Assistant で **HACS** を開く
2. 右上のメニュー → **カスタムリポジトリ** を選択
3. このリポジトリの URL を追加し、カテゴリに **Dashboard（ダッシュボード）** を選択
4. **Face IF Card** をダウンロード
5. ブラウザをリロード

### 手動インストール

1. `face-if-card.js` を `/config/www/face-if-card.js` に配置
2. **設定 → ダッシュボード → リソース** に以下を追加
   - URL: `/local/face-if-card.js`
   - リソースタイプ: `JavaScript モジュール`

## 設定例

### 基本設定

```yaml
type: custom:face-if-card
name: AI Assistant
entity: assist_satellite.living_room
message_entity: input_text.ai_last_reply
show_name: false
show_state: true
font_family: "'PixelMplus10', monospace"
overlay: false
faces:
  idle:
    text: "( - _ - )"
    animation: breathe
    color: "#6b7280"
  listening:
    text: "( o _ o )"
    animation: pulse
    color: "#38bdf8"
  processing:
    frames:
      - "( ・_・? )"
      - "( ・_・ )"
    interval: 400
    color: "#facc15"
  responding:
    frames:
      - "( ^ o ^ )"
      - "( ^ - ^ )"
    interval: 220
    color: "#4ade80"
  alert:
    text: "( > _ < )"
    animation: shake
    color: "#f87171"
```

### フルスクリーンオーバーレイ設定（アクティブ時のみパッと表示）

```yaml
type: custom:face-if-card
entity: assist_satellite.living_room
message_entity: input_text.ai_last_reply
overlay: true
overlay_trigger: active
# overlay_states:
#   - listening
#   - processing
#   - responding
```

`overlay: true` の場合、Top Layer の `<dialog>` を使ってアニメーションなしで画面全体へ即座にオーバーレイします。  
ダッシュボード編集モードおよびカードプレビュー時はオーバーレイを開かず、インライン表示（`OVERLAY` バッジ付き）になるため安全に編集できます。

### 横並びレイアウト（ワイドタブレット向け）+ 複数状態バッジ + タップアクション

```yaml
type: custom:face-if-card
name: Living AI
entity: assist_satellite.living_room
message_entity: sensor.ai_reply
message_attribute: full_text
message_prefix: "▸ "
layout: horizontal
show_name: true
show_state: true
max_message_lines: 3
status_entities:
  - entity: binary_sensor.vacuum_running
    badge: "🧹"
    state: "on"
    label: "掃除中"
  - entity: binary_sensor.window_open
    badge: "🪟"
    states:
      - "on"
      - "open"
    label: "窓オープン"
tap_action:
  action: more-info
```

## オプション一覧

| オプション | 型 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `entity` | `string` | `""` | 状態を参照するアシストサテライト（`assist_satellite.*`。省略時は `idle` 顔で表示） |
| `name` | `string` | `""` | カード上部に表示する名前 |
| `show_name` | `boolean` | `false` | `name` を表示するか |
| `show_state` | `boolean` | `true` | 状態ラベル（ピル表示）を表示するか |
| `show_indicator` | `boolean` | `true` | `processing` 等の思考中ドット（`...`）を表示するか |
| `overlay` | `boolean` | `false` | `true` で画面全体へアニメーションなしにパッとオーバーレイ表示 |
| `overlay_trigger` | `"active" \| "always" \| "tap"` | `"active"` | オーバーレイを開くタイミング（`active`=アクティブ状態時、`always`=常時、`tap`=タップ時） |
| `overlay_states` | `string[] \| string` | `[]` | `active` モードでオーバーレイする状態一覧（省略時は `idle` / `unavailable` / `unknown` 等以外） |
| `message_entity` | `string` | `""` | 吹き出しに表示するメッセージのエンティティ（`input_text` / `sensor` / `text`） |
| `message_attribute` | `string` | `""` | `state` の代わりに参照する属性名 |
| `message_prefix` | `string` | `""` | メッセージ先頭に付ける接頭辞（例: `▸ `） |
| `keep_message_space` | `boolean` | `true` | メッセージが空でも最小高さを維持してガタつきを防ぐ |
| `hide_empty_message` | `boolean` | `false` | `true` でメッセージが空のとき吹き出しを完全に非表示 |
| `max_message_lines` | `number` | `0` | メッセージの最大行数（`0` で無制限） |
| `layout` | `"vertical" \| "horizontal"` | `"vertical"` | 吹き出しの位置（下 / 右。狭い幅では自動で縦並びにフォールバック） |
| `status_entities` | `array` | `[]` | バッジ表示に使う監視エンティティの配列（`{ entity, badge, state/states, label, color }`） |
| `font_family` | `string` | PixelMplus10 + 等幅フォールバック | 顔文字とメッセージに適用するフォント |
| `faces` | `object` | 内蔵デフォルト | 状態ごとの顔文字・色・アニメーション上書き |
| `tap_action` | `object` | `{ action: "more-info" }` | カードタップ時の Home Assistant 標準アクション |

## `faces` の仕様

各状態キー（大文字・小文字を区別せず照合）に対して、文字列またはオブジェクトを指定できます。

```yaml
faces:
  idle: "( ˘ _ ˘ )"           # 文字列のみの省略指定も可能
  responding:
    frames:                   # 2フレーム以上で自動コマ送り
      - "( ^ o ^ )"
      - "( ^ - ^ )"
    interval: 220             # ミリ秒（下限 80ms）
    animation: bounce         # none | breathe | pulse | blink | bounce | shake | float
    color: "#4ade80"
    border_color: "#22c55e"   # 枠線色の個別指定（任意）
    label: "しゃべり中"        # 状態ラベルの上書き（任意）
```

※ `faces` で既存のフレーム顔（例: `processing`）を `text` で上書きした場合、または単一顔を `frames` で上書きした場合、デフォルト側の `frames` / `text` は引き継がれません。

### 内蔵のデフォルト状態

| 状態 | デフォルト表示 | 色 | アニメーション |
| --- | --- | --- | --- |
| `idle` | `( - _ - )` | `#6b7280` | `breathe` |
| `listening` | `( o _ o )` | `#38bdf8` | `pulse` |
| `processing` | `( ・_・? )` / `( ・_・ )` (400ms) | `#facc15` | `blink` |
| `responding` | `( ^ o ^ )` / `( ^ - ^ )` (220ms) | `#4ade80` | `none` |
| `alert` / `error` | `( > _ < )` | `#f87171` | `shake` |
| `unavailable` / `unknown` | `( ? _ ? )` | `#9ca3af` | `none` |

よく使われる別名（`thinking` → `processing`, `speaking` → `responding`, `standby` → `idle`, `warning` → `alert` 等）も自動的にフォールバックします。

## CSS カスタム変数

テーマや `card-mod` から以下の変数で調整できます。

- `--face-if-font-family`: フォントファミリー
- `--face-if-padding`: カード内余白（デフォルト: `14px`）
- `--face-if-message-background`: 吹き出し背景色
- `--face-if-message-border`: 吹き出し枠線色
- `--face-if-overlay-background`: フルスクリーンオーバーレイ背景色（デフォルト: `rgba(10, 14, 24, 0.94)`）

## ライセンス

MIT
