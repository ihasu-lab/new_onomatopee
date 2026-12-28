# SPEC.md — 新しいオノマトペ「ぐにっぺ」

## 1. 概要
ログイン・DB・外部音源ファイル不要の1画面完結Webトイ。
4軸のパラメータと文字単位の「こね」操作で、実在しないオノマトペを生成・調整し、SVG図形と合成音で体験してPNGカードとして保存する。

- 開発方針: 12/26〜1/4 の短期スプリント単位（1本目MVPは3日完結）
- 固定タイトル / OGP: 新しいオノマトペ「ぐにっぺ」
- 動的見出し: `新しいオノマトペ『{currentWord}』`（現在の文字配列と連動）
- フッター表記: `Based on sound symbolism (Bouba/Kiki effect)`

## 2. スコープ
### やること（MVP）
- レスポンシブな1カラムUI（スマホ片手操作優先）
- 4軸スライダーとSVG閉曲線のリアルタイム変形
  - `roundness` (0.0–1.0): 尖り(キキ) ↔ 丸み(ブーバ)
  - `mass` (0.0–1.0): 軽・細・高音 ↔ 重・太・低音
  - `taper` (0.0–1.0): 均等 ↔ 先細り・抜け感（例: `るぅっと`）
  - `motionSpeed` (0.0–1.0): 遅い・粘る ↔ 速い・一瞬
- `isLooping` トグル（単発 / 揺れループ、任意）
- オノマトペ表示＆文字タップでの「こね」メニュー
  - 清音 / 濁音 / 半濁音サイクル
  - 大文字 / 小文字サイクル（`う`↔`ぅ`, `つ`↔`っ`, `や`↔`ゃ` 等）
  - 直後への `っ` / `ー` / `ん` 挿入
  - 文字削除（最低1文字は維持）
- 「別の案をこねる」再生成ボタン
- Web Audio API による合成音再生（`AudioContext` はユーザー操作後に初期化）
- SVG図形＋見出しを合成したPNGカード書き出し

### やらないこと（MVP外）
- 認証・ユーザー管理・サーバーDB
- 画像アップロードからのVLM解析
- 複雑な2Dマップ図鑑・ランキング・課金導線

## 3. 技術スタック
- Next.js (App Router) / TypeScript / Tailwind CSS
- デプロイ: Vercel
- 状態管理: React state（必要なら `localStorage` に直近履歴のみ）

## 4. データモデル
- `CharToken`: `{ id: string; text: string }`
- `LabState`: `{ roundness: number; mass: number; taper: number; motionSpeed: number; isLooping: boolean; chars: CharToken[]; seed: number }`

## 5. 完了条件（Definition of Done）
- `npm run lint` と `npm run build` がエラーなく通る
- スライダー操作・文字こね・音再生・PNG保存がブラウザ上で破綻なく動く