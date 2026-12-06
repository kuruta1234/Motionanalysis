// 問題点 → 考えられる原因・追加評価・改善方針・具体的訓練 の知識ベース
// ※ 一般的な臨床知見に基づく提案であり、最終判断は担当療法士が行うこと。

/** 訓練ライブラリ */
export const EX = {
  quad_setting: { name: '大腿四頭筋セッティング（パテラセッティング）', aim: '膝伸展筋の賦活・膝最終伸展の獲得', method: '長座位で膝窩にタオルを置き、タオルを押しつぶすように膝を伸ばして大腿四頭筋を収縮。5秒保持。', dose: '10回 × 2〜3セット/日', progression: 'SLR → 端座位での膝伸展（重錘0.5〜2kg）', caution: '膝に痛みがある場合は収縮強度を下げる' },
  tke: { name: '膝最終伸展運動（TKE: Terminal Knee Extension）', aim: '立位での膝最終伸展の獲得・内側広筋の強化', method: '立位で膝裏にセラバンドを掛け前方に固定。軽度屈曲位から膝を伸ばしきって3秒保持。', dose: '15回 × 2〜3セット', progression: 'バンド強度を上げる → 片脚立位で実施', caution: '過伸展（反張膝）まで押し込まない' },
  slr: { name: 'SLR（下肢伸展挙上）', aim: '大腿四頭筋・股関節屈筋の筋力強化', method: '背臥位で反対側膝を立て、膝を伸ばしたまま下肢を30〜45°挙上し3秒保持してゆっくり下ろす。', dose: '10回 × 2〜3セット', progression: '足関節に重錘（0.5〜2kg）', caution: '腰椎の過前弯に注意。腹部を軽く引き締めて行う' },
  sts_training: { name: '椅子からの立ち上がり練習', aim: '下肢伸展筋力・起立動作能力の向上', method: '腕を胸の前で組み、足を膝より少し後方に引いて、お辞儀をするように体幹を前傾してから立ち上がる。ゆっくり座る。', dose: '10回 × 2〜3セット（30秒椅子立ち上がりも可）', progression: '座面を低くする → 腕組み → 重錘ベスト・片脚寄り荷重', caution: '血圧変動・ふらつきに注意。必要に応じて前方に支持物' },
  mini_squat: { name: 'ミニスクワット（壁/手すり支持）', aim: '大腿四頭筋・殿筋群の筋力強化、荷重下での膝コントロール', method: '足を肩幅に開き、膝がつま先の方向に向くよう注意しながら膝を30〜60°屈曲し、ゆっくり戻る。', dose: '10〜15回 × 2〜3セット', progression: '屈曲角度を深く → 支持なし → 片脚荷重寄り（スプリットスクワット）', caution: '膝が内側に入らない（knee-in）ように。疼痛が出ない範囲で' },
  step_up: { name: 'ステップアップ（踏み台昇降）', aim: '片脚での支持・推進力、階段昇降能力の向上', method: '10〜20cmの台に患側（弱い側）から昇り、反対側を揃える。降りる時はゆっくり。', dose: '10回 × 2〜3セット（左右）', progression: '台の高さを上げる → 手すりなし → 前方/側方ステップダウン', caution: '手すりを設置し転倒予防。膝が内側に入らないように' },
  bridge: { name: 'ブリッジ（殿部挙上）', aim: '大殿筋・ハムストリングスの強化、股関節伸展の獲得', method: '背臥位で両膝を立て、殿部を持ち上げて肩〜膝が一直線になる位置で3〜5秒保持。', dose: '10回 × 2〜3セット', progression: '片脚ブリッジ → ボール上ブリッジ', caution: '腰を反りすぎない（腹部を引き締める）' },
  side_abd: { name: '側臥位での股関節外転', aim: '中殿筋の強化（立脚期の骨盤安定性）', method: '側臥位で下側の膝を曲げ、上側の下肢を膝を伸ばしたままやや後方へ向けて挙上（つま先は正面）。2〜3秒保持。', dose: '10回 × 2〜3セット', progression: '重錘・セラバンド → 立位での外転 → サイドブリッジ', caution: '骨盤が後方に倒れないように。股関節屈曲での代償に注意' },
  clam: { name: 'クラムシェル', aim: '股関節外旋筋・中殿筋後部線維の強化（膝外反の制御）', method: '側臥位で股・膝関節を軽度屈曲し、踵を合わせたまま上側の膝を開く。', dose: '15回 × 2〜3セット', progression: 'セラバンドを膝上に巻く', caution: '骨盤が後ろへ回らないように' },
  standing_abd: { name: '立位での股関節外転・片脚支持練習', aim: '荷重位での中殿筋活動、骨盤水平保持', method: '手すりにつかまり、支持脚で骨盤を水平に保ったまま反対側の下肢を側方へ挙上。鏡で骨盤の傾きを確認。', dose: '10回 × 2〜3セット（左右）', progression: '支持を減らす → セラバンド → 片脚立位保持', caution: '体幹を側屈させない' },
  hip_flexor_stretch: { name: '腸腰筋ストレッチ（ハーフニーリング/ランジ姿勢）', aim: '股関節伸展可動域の拡大（立脚後期の股関節伸展）', method: '片膝立ち（またはランジ立位）で骨盤を後傾させたまま、体重を前方へ移して後ろ脚の股関節前面を伸張。', dose: '30秒 × 3回（左右）', progression: '同側上肢を挙上して伸張を強める', caution: '腰椎を反らせない。膝下にクッション' },
  thomas_stretch: { name: '背臥位での股関節伸展ストレッチ（トーマス肢位）', aim: '股関節屈曲拘縮の改善', method: 'ベッド端で反対側の膝を抱え、ストレッチ側の下肢をベッド端から下垂させて股関節前面を伸張。', dose: '30秒 × 3回', progression: '療法士による他動ストレッチ・腹臥位保持（10〜20分）', caution: '腰痛・人工股関節術後の脱臼肢位に注意' },
  calf_stretch: { name: '下腿三頭筋ストレッチ（壁押し）', aim: '足関節背屈可動域の拡大', method: '壁に手をつき、伸ばす側を後方に引いて踵を床につけたまま前方へ体重移動。膝伸展位（腓腹筋）と膝屈曲位（ヒラメ筋）の両方で実施。', dose: '30秒 × 3回（各肢位）', progression: '傾斜板（ストレッチボード）上での立位保持', caution: 'つま先を正面に向け、足部の回外・回内で代償しない' },
  heel_raise: { name: 'カーフレイズ（踵上げ）', aim: '下腿三頭筋の強化、立脚後期の推進力向上', method: '手すりにつかまり、両足で踵を高く上げて2秒保持、ゆっくり下ろす。', dose: '15〜20回 × 2〜3セット', progression: '片脚 → 段差の縁で可動域を拡大', caution: '足部の外側荷重（内反）にならないよう母趾球で押す' },
  toe_raise: { name: 'トウレイズ（つま先上げ）・前脛骨筋トレーニング', aim: '足関節背屈筋の強化（遊脚期のトウクリアランス）', method: '座位または壁に背をつけた立位で、踵をつけたままつま先を持ち上げて2秒保持。', dose: '15〜20回 × 2〜3セット', progression: 'セラバンドで抵抗 → 踵歩き', caution: '足趾伸筋のみでの代償に注意。電気刺激（FES）の併用も検討' },
  ankle_rom: { name: '足関節背屈可動域練習（自動介助/他動）', aim: '足関節背屈可動域の確保', method: '長座位でタオルを足底に掛けて手前に引き、足関節を背屈。療法士による距腿関節モビライゼーションも併用。', dose: '30秒 × 3回、1日2〜3回', progression: '荷重位（ランジ）での背屈', caution: '痙縮がある場合はゆっくり持続的に伸張' },
  knee_flex_rom: { name: 'ヒールスライド（膝屈曲可動域練習）', aim: '膝屈曲可動域の拡大', method: '背臥位または長座位で踵を床の上で滑らせて膝を最大屈曲し、数秒保持して戻す。', dose: '10回 × 2〜3セット', progression: '座位でのタオル牽引・自転車エルゴメータ', caution: '術後は許可された範囲内で' },
  rectus_stretch: { name: '大腿直筋ストレッチ（腹臥位/側臥位）', aim: '大腿直筋の短縮・過活動の軽減（遊脚期膝屈曲の拡大）', method: '腹臥位（または側臥位）で足首を持ち、踵を殿部に近づけ大腿前面を伸張。骨盤が前傾しないよう腹部に力を入れる。', dose: '30秒 × 3回', progression: '股関節伸展位を加える', caution: '腰椎前弯の増強に注意' },
  swing_practice: { name: '振り出し練習（遊脚期の股・膝屈曲協調）', aim: '遊脚期の膝屈曲・トウクリアランスの改善', method: '手すり支持の立位で、股関節・膝関節を同時に屈曲させて足部を前方へ振り出し、踵から接地する。低い障害物をまたぐ練習も有効。', dose: '10回 × 2〜3セット（左右）', progression: '障害物の高さを上げる → 歩行中に意識', caution: '支持脚側の転倒に注意' },
  step_length_training: { name: '歩幅拡大練習（床マーカー歩行）', aim: '歩幅・歩行速度の改善', method: '床にテープで目標歩幅（身長の約40%）の目印をつけ、踵から接地して目印を踏むように歩く。', dose: '10m × 5〜10往復', progression: '目印間隔を広げる → 速歩 → 方向転換を加える', caution: '速度より姿勢を優先。必要時は介助・歩行補助具' },
  metronome_gait: { name: 'メトロノーム歩行（リズム聴覚刺激）', aim: 'ケイデンス・歩行リズムの改善', method: '快適ケイデンスより5〜10%速いテンポのメトロノーム（アプリ可）に合わせて歩く。', dose: '2〜3分 × 3〜5回', progression: 'テンポを段階的に上げる → 音なしで再現', caution: 'パーキンソン病ではすくみ足対策としても有効' },
  gait_endurance: { name: '段階的歩行練習（持久性）', aim: '歩行速度・持久力の向上', method: '快適速度での歩行を、距離または時間を決めて実施。速歩と通常歩行を交互に行うインターバル歩行も有効。', dose: '10〜20分/日、週3〜5回（Borg 11〜13）', progression: '時間・速度を10%ずつ増やす → 屋外歩行', caution: '心疾患・高血圧ではバイタル確認。息切れ・疼痛で中止' },
  weight_shift: { name: '重心移動練習（前後・左右）', aim: '患側への荷重・荷重感覚の改善', method: '平行棒内で足を肩幅に開き、左右（前後）へゆっくり体重を移して2〜3秒保持。体重計2台で荷重量を確認するとよい。', dose: '10回 × 2〜3セット', progression: 'ステップ肢位で前後移動 → 患側片脚支持', caution: '体幹を側屈させず骨盤ごと移動する' },
  sls_training: { name: '片脚立位練習', aim: '静的バランス・股関節周囲筋の協調性向上', method: '手すりや台に手を添え、片脚立位を保持。骨盤を水平、体幹をまっすぐ保つ。', dose: '10〜30秒 × 3〜5回（左右）', progression: '支持なし → 閉眼 → 不安定面（バランスマット）', caution: '必ず支持物のそばで実施し転倒を予防' },
  tandem: { name: 'タンデム立位・タンデム歩行', aim: '側方バランス・支持基底面の狭い姿勢での制御', method: '一直線上に踵とつま先をつけて立つ（または歩く）。', dose: '立位 10〜30秒 × 3回 / 歩行 3〜5m × 5往復', progression: '支持なし → 閉眼・頭部回旋を加える', caution: '壁際や平行棒内で実施' },
  reach_training: { name: 'リーチ練習（ファンクショナルリーチ）', aim: '支持基底面内外への重心移動能力の改善', method: '立位で前方・側方の目標物へ手を伸ばし、戻る。足は動かさない。', dose: '10回 × 2〜3セット（各方向）', progression: '距離を伸ばす → 床の物を拾う → 片脚立位でのリーチ', caution: '踵が浮く・膝が折れるなどの代償に注意' },
  side_step: { name: 'サイドステップ（横歩き）', aim: '中殿筋の強化・側方安定性', method: '手すりに沿って横方向へ歩く。骨盤を水平に保ち、つま先は正面。', dose: '5m × 5往復', progression: '膝上・足首にセラバンド → 速度を上げる', caution: '体幹の側屈での代償に注意' },
  line_walking: { name: 'ライン歩行（歩隔コントロール）', aim: '適切な歩隔・側方安定性の獲得', method: '床に2本のライン（間隔は肩幅程度）を引き、その内側に沿って歩く。', dose: '10m × 5往復', progression: 'ラインの間隔を狭める → 速度を上げる', caution: 'ワイドベースの背景にバランス障害がある場合は介助下で' },
  trunk_stability: { name: '体幹安定化（ドローイン・四つ這い対角挙上）', aim: '腹横筋・多裂筋による体幹安定性', method: '背臥位で腹部を軽くへこませ呼吸を止めずに10秒保持（ドローイン）。四つ這いで対側の手と足を挙上して保持。', dose: '10秒 × 10回 / 対角挙上 10回 × 2セット', progression: 'プランク・サイドブリッジ', caution: '腰痛の増悪に注意' },
  thoracic_ext: { name: '胸椎伸展運動（タオル・フォームローラー）', aim: '胸椎後弯の改善、体幹伸展可動域の確保', method: '背臥位で肩甲骨下にバスタオルを丸めて入れ、両手を頭の後ろで組み胸を開く。座位で背もたれを支点に胸を反らす。', dose: '10回 × 2セット', progression: 'フォームローラー上での伸展・上肢挙上を加える', caution: '骨粗鬆症では過度な負荷を避ける' },
  back_extensor: { name: '背筋群の強化（腹臥位体幹伸展・座位での背筋伸展）', aim: '体幹伸展筋の強化、前傾姿勢の改善', method: '腹臥位で腹部下に枕を入れ、上半身を少し持ち上げて3秒保持。座位で背筋を伸ばし壁から後頭部を離さないように保持。', dose: '10回 × 2〜3セット', progression: '上肢挙上を加える', caution: '腰痛がある場合は腹臥位を避け座位で' },
  eccentric_sit: { name: 'ゆっくり着座練習（遠心性制御）', aim: '着座時の大腿四頭筋の遠心性収縮・動作制御', method: '立位から3〜5秒かけて体幹を前傾させながらゆっくり座る。殿部が座面に触れたら再び立つ（タッチ&ゴー）。', dose: '10回 × 2セット', progression: '座面を低くする → 途中で止める', caution: '後方への転倒予防として後方に介助者' },
  forward_lean_sts: { name: '体幹前傾を誘導した起立練習', aim: '起立時の前方への重心移動の獲得', method: '前方の台やテーブル上の目標物に向かって手を伸ばす（またはお辞儀する）ように体幹を前傾させ、「鼻が膝を越える」タイミングで離殿する。', dose: '10回 × 2セット', progression: '目標を外す → 腕組み → 座面を低く', caution: '前方への転倒予防として前方に支持物を置く' },
  foot_position_sts: { name: '足部の引き込み指導（起立準備）', aim: '起立に有利な足部位置（膝より後方）の学習', method: '起立前に足を膝の真下より拳1つ分後方に引き、両足に均等に荷重してから立つ。床にテープで足位置の目印をつける。', dose: '起立練習のたびに毎回', progression: '自身で準備できるよう口頭指示を減らす', caution: '足関節背屈制限がある場合は ROM 練習を併用' },
  hip_ext_standing: { name: '立位での股関節伸展（殿筋）練習', aim: '立位・立脚後期での股関節伸展の獲得', method: '手すりにつかまり、体幹をまっすぐ保ったまま下肢を後方へ伸ばす。骨盤を前に押し出し「お尻を締める」意識で立位保持する練習も併用。', dose: '10回 × 2〜3セット（左右）', progression: 'セラバンド → 片脚支持で反対側を後方へ', caution: '腰を反らせて代償しない' },
  hamstring_curl: { name: 'ハムストリングス強化（立位/腹臥位での膝屈曲）', aim: '膝屈筋の強化、反張膝の制御', method: '手すりにつかまり、立位で踵を殿部に近づけるように膝を屈曲。腹臥位でも可。', dose: '10〜15回 × 2〜3セット', progression: '重錘・セラバンド', caution: '股関節の屈曲での代償に注意' },
  knee_control_stance: { name: '立脚期の膝軽度屈曲コントロール練習', aim: '反張膝の予防・膝のニュートラル保持', method: 'ステップ肢位で前脚に荷重しながら膝を軽度屈曲（約10〜15°）に保つ。鏡や膝の下のマーカーでフィードバック。', dose: '10回 × 2〜3セット', progression: '前方ステップ → 歩行中の意識づけ', caution: '必要に応じて膝装具・足関節装具（底屈制限）を検討' },
  knee_in_correction: { name: 'knee-in 修正スクワット（ミラー/バンド）', aim: '荷重時の動的膝外反の修正', method: '鏡の前で膝上にセラバンドを巻き、膝を外に押し広げるようにしてつま先と膝の向きを揃えてスクワット。', dose: '10回 × 2〜3セット', progression: 'フォワードランジ → 片脚スクワット → ステップダウン', caution: '足部の過回内（扁平足）があればインソールも検討' },
  foot_intrinsic: { name: '足部内在筋トレーニング（タオルギャザー・ショートフット）', aim: '足部アーチの保持・足部からの膝アライメント制御', method: '座位で足趾でタオルをたぐり寄せる。足趾を曲げずに母趾球と踵を近づけてアーチを高める（ショートフット）。', dose: 'タオル 3回 / ショートフット 5秒 × 10回', progression: '立位 → 片脚立位でのショートフット', caution: '足趾の過度な屈曲で代償しない' },
  arm_swing: { name: '腕振りを意識した歩行（ノルディックポール）', aim: '腕振り・体幹回旋の改善、歩行リズムの向上', method: '両手にポールを持つか、手を大きく前後に振りながら歩く。肩の力を抜き、肘を軽く曲げる。', dose: '5〜10分 × 1〜2回/日', progression: '速度を上げる → 方向転換', caution: '肩関節痛がある場合は振り幅を調整' },
  trunk_rotation: { name: '体幹回旋・肩甲帯の可動性練習', aim: '体幹回旋可動域の改善（腕振りの前提）', method: '座位で両腕を胸の前で組み、左右へゆっくり体幹を回旋。側臥位で上側の上肢を開くオープンブック。', dose: '10回 × 2セット（左右）', progression: '立位での回旋 → ステップと協調', caution: 'めまいに注意してゆっくり' },
  pendulum: { name: 'コッドマン体操（振り子運動）', aim: '肩関節のリラクセーション・疼痛緩和・可動域維持', method: '健側の手を台につき前屈位で、患側上肢を脱力して下垂。体幹の揺れで腕を前後・左右・円を描くように揺らす。', dose: '各方向10回 × 2〜3セット', progression: '軽い重錘を持つ', caution: '腕の力で振らない' },
  wand_ex: { name: '棒体操（自動介助運動）', aim: '肩関節屈曲・外転可動域の拡大', method: '背臥位で両手で棒を持ち、健側で誘導しながら頭上へ挙上。座位・立位でも実施。', dose: '10回 × 2〜3セット', progression: '背臥位 → 座位 → 立位 → 自動運動', caution: '疼痛が残らない範囲で。肩すくめをしない' },
  wall_slide: { name: 'ウォールスライド（壁登り運動）', aim: '肩関節屈曲・外転の自動運動、前鋸筋の活動', method: '壁に向かって立ち、前腕を壁につけて上方へ滑らせる。肩をすくめないよう肩甲骨を下げた状態を保つ。', dose: '10回 × 2〜3セット', progression: '壁から手を離して保持 → 側方（外転）', caution: '代償（体幹反り・肩すくめ）が出る手前で止める' },
  scap_setting: { name: '肩甲骨セッティング（下制・内転）', aim: '肩甲帯挙上の代償の抑制、下部僧帽筋の活動', method: '座位または立位で肩をすくめずに、肩甲骨を「下げて寄せる」位置で5秒保持。', dose: '5秒 × 10回 × 2セット', progression: 'この肢位を保ったまま上肢挙上', caution: '過度な胸の張り・腰の反りに注意' },
  serratus_punch: { name: '前鋸筋トレーニング（セラタスパンチ）', aim: '肩甲骨上方回旋の改善', method: '背臥位で肘を伸ばした腕を天井へ向け、肩甲骨ごと拳をさらに天井へ突き出して戻す。', dose: '15回 × 2〜3セット', progression: '重錘 → 壁プッシュアッププラス', caution: '肩甲骨の挙上（すくみ）を伴わない' },
  cuff_er: { name: '腱板（外旋筋）トレーニング', aim: '上腕骨頭の求心位保持、挙上時のインピンジメント予防', method: '肘を体側につけ90°屈曲位でセラバンドを持ち、肘を体から離さずに前腕を外側へ開く。', dose: '15回 × 2〜3セット', progression: 'バンド強度 → 外転位での外旋', caution: '肩前面の疼痛があれば負荷を下げる' },
  posterior_stretch: { name: '肩後方組織のストレッチ（クロスボディ/スリーパー）', aim: '肩関節後方タイトネスの改善', method: '患側上肢を反対側の手で胸の前へ水平内転方向に引き寄せる。側臥位で肩90°屈曲位からの内旋（スリーパーストレッチ）。', dose: '30秒 × 3回', progression: '療法士による後方関節包モビライゼーション', caution: '疼痛の強い場合は強度を下げる' },
  elbow_rom: { name: '肘関節伸展可動域・上腕三頭筋練習', aim: '肘伸展可動域・筋力の確保', method: '肘伸展のストレッチ（台上で前腕を支持して重力で伸張）と、背臥位・座位での肘伸展運動。', dose: '30秒 × 3回 / 10回 × 2セット', progression: '重錘・プッシュアップ', caution: '痙縮が強い場合はゆっくりした伸張と姿勢調整' },
  task_reach: { name: '課題指向型リーチ練習（棚へのリーチ）', aim: '実生活での上肢挙上動作の獲得', method: '肩の高さ〜頭上の棚にコップや物品を置く・取る。体幹の側屈や反りが出ない高さから開始。', dose: '10回 × 2〜3セット', progression: '棚の高さ・物品の重さを上げる', caution: '肩すくめ・体幹代償が出る高さは避ける' },
  cognitive_feedback: { name: 'ビデオ・ミラーによるフィードバック練習', aim: '自身の動作パターンの認識と修正', method: '本アプリの解析動画や鏡を用いて、問題となる動作を本人と確認し、修正ポイントを1つに絞って反復。', dose: '練習ごとに数分', progression: 'フィードバック頻度を徐々に減らす（内在化）', caution: '一度に多くを指摘しすぎない' },
};

/** 問題点の知識ベース */
export const KB = {
  // ── 歩行（時間・距離因子）
  slow_speed: {
    title: '歩行速度の低下', category: '歩行',
    description: '歩行速度は「第6のバイタルサイン」とされ、生活機能・転倒・予後と強く関連します。1.0 m/s 未満はサルコペニア（AWGS 2019）の基準、0.8 m/s 未満は屋外歩行の制限と関連します。',
    causes: ['下肢筋力（特に股関節伸展筋・足関節底屈筋）の低下', '歩幅の短縮・ケイデンスの低下', 'バランス能力の低下・転倒恐怖感', '持久力（心肺機能）の低下', '疼痛'],
    checks: ['10m歩行テスト（快適・最大）', 'TUG（Timed Up & Go）', '6分間歩行テスト', '下肢MMT・握力', 'FES-I（転倒恐怖感）'],
    strategies: ['歩幅とケイデンスのどちらが主因かを確認し、主因に対する練習を優先', '下肢の抗重力筋・推進筋（殿筋・下腿三頭筋）の筋力強化', '段階的な歩行量の増加（持久性）'],
    exercises: ['gait_endurance', 'step_length_training', 'heel_raise', 'sts_training'],
  },
  low_cadence: {
    title: 'ケイデンス（歩行率）の低下', category: '歩行',
    description: '1分あたりの歩数が少ない状態。歩行リズムの低下は歩行速度低下に直結します。',
    causes: ['運動開始・リズム生成の障害（パーキンソン病など）', '下肢筋力低下・持久力低下', 'バランス低下による慎重歩行', '疼痛'],
    checks: ['10m歩行（歩数・時間）', 'UPDRS（パーキンソン病の場合）', 'バランス評価（BBS, Mini-BESTest）'],
    strategies: ['リズム聴覚刺激（メトロノーム）によるテンポの再学習', '安全性を確保した上での速歩練習'],
    exercises: ['metronome_gait', 'gait_endurance', 'arm_swing'],
  },
  short_step: {
    title: '歩幅の短縮', category: '歩行',
    description: '1歩の距離が短い状態。反対側の立脚後期の股関節伸展不足や、振り出し側の股関節屈曲不足が原因となることが多いです。',
    causes: ['立脚後期の股関節伸展可動域制限（腸腰筋の短縮）', '下腿三頭筋の筋力低下（推進力低下）', '遊脚期の股関節屈曲筋力低下', 'バランス低下・転倒恐怖感による慎重歩行', 'パーキンソン病などの運動の狭小化'],
    checks: ['トーマステスト（股関節屈曲拘縮）', '足関節背屈 ROM', 'カーフレイズ回数（片脚）', '2ステップテスト'],
    strategies: ['反対側の立脚後期の股関節伸展・足関節背屈の可動域確保', '推進力（下腿三頭筋・大殿筋）の強化', '視覚手がかり（床マーカー）を用いた歩幅練習'],
    exercises: ['step_length_training', 'hip_flexor_stretch', 'heel_raise', 'bridge'],
  },
  step_asym: {
    title: '歩幅の左右差', category: '歩行',
    description: '左右の歩幅が異なる状態。片麻痺・疼痛・下肢の機能差でよく見られ、多くの場合「短い側の歩幅」は反対側（支持側）の立脚後期の問題を反映します。',
    causes: ['片側の立脚後期の股関節伸展不足（短い歩幅の反対側）', '片側の荷重回避（疼痛・恐怖）', '片側の遊脚期の振り出し不良', '脚長差'],
    checks: ['左右の股関節伸展・足関節背屈 ROM', '片脚立位時間の左右差', '荷重量の左右差（体重計2台）', '疼痛評価'],
    strategies: ['歩幅の短い側の反対側（支持脚）での立脚後期の練習', '患側への荷重練習', '左右対称のリズムでの歩行練習'],
    exercises: ['weight_shift', 'step_length_training', 'hip_flexor_stretch', 'cognitive_feedback'],
  },
  stance_asym: {
    title: '立脚時間の左右差（荷重回避）', category: '歩行',
    description: '片側の立脚期が短い状態。疼痛、筋力低下、支持性低下による荷重回避（逃避性歩行）を示唆します。',
    causes: ['患側下肢の疼痛（関節症・術後）', '患側下肢の支持性（膝伸展筋・股外転筋）の低下', '患側の感覚障害・荷重への不安', 'バランス能力の低下'],
    checks: ['疼痛（NRS）', '片脚立位時間の左右差', '患側下肢 MMT', '感覚検査（表在・深部）', '荷重率'],
    strategies: ['疼痛管理（物理療法・負荷量調整・補助具）', '患側への段階的な荷重練習', '患側下肢の支持筋（大腿四頭筋・中殿筋）の強化'],
    exercises: ['weight_shift', 'step_up', 'sls_training', 'standing_abd'],
  },
  // ── 歩行（関節運動）
  stiff_knee: {
    title: '遊脚期の膝屈曲不足（スティッフニー歩行）', category: '歩行',
    description: '遊脚期に膝が十分に曲がらず、足部が床に引っかかりやすい状態。分回し歩行や骨盤挙上などの代償を伴うことがあります。',
    causes: ['大腿直筋の過活動・痙縮（脳卒中など）', '膝屈曲可動域制限（術後・拘縮）', '前遊脚期の推進力（下腿三頭筋・股関節屈筋）不足', '歩行速度の低下', '疼痛による防御'],
    checks: ['膝屈曲 ROM', '尻上がり現象（Ely テスト）', 'MAS（痙縮）', '下腿三頭筋・股関節屈筋の筋力'],
    strategies: ['大腿直筋の伸張・過活動の抑制', '膝屈曲可動域の確保', '前遊脚期の蹴り出し（足関節底屈）と股関節屈曲の協調的な振り出し練習'],
    exercises: ['rectus_stretch', 'knee_flex_rom', 'swing_practice', 'heel_raise'],
  },
  knee_hyperext: {
    title: '立脚期の膝過伸展（反張膝）', category: '歩行',
    description: '立脚期に膝が過伸展する状態。膝関節後方組織へのストレスとなり、疼痛・変形の原因となります。',
    causes: ['大腿四頭筋の筋力低下（膝を伸展位でロックして支持）', '下腿三頭筋の痙縮・短縮、足関節背屈制限', 'ハムストリングスの筋力低下', '固有感覚の低下', '立脚初期の膝屈曲（衝撃吸収）の欠如'],
    checks: ['足関節背屈 ROM（膝伸展位）', '大腿四頭筋・ハムストリングス MMT', 'MAS（下腿三頭筋）', '膝関節位置覚'],
    strategies: ['足関節背屈可動域の確保と、必要に応じて底屈制限付き短下肢装具の検討', '膝軽度屈曲位での荷重コントロールの再学習', '大腿四頭筋（遠心性）・ハムストリングスの強化'],
    exercises: ['knee_control_stance', 'calf_stretch', 'hamstring_curl', 'mini_squat'],
  },
  knee_flexed_stance: {
    title: '立脚期の膝伸展不足（屈曲位歩行）', category: '歩行',
    description: '立脚中期でも膝が伸びきらない状態（クラウチ傾向）。大腿四頭筋への負担が大きく、疲労しやすくなります。',
    causes: ['膝関節伸展可動域制限（屈曲拘縮）', '股関節屈曲拘縮（腸腰筋短縮）', '大腿四頭筋（特に最終伸展域）の筋力低下', 'ハムストリングスの短縮', '下腿三頭筋の筋力低下（脛骨の前方移動）'],
    checks: ['膝伸展 ROM（エクステンションラグの有無）', 'トーマステスト', 'SLR 角度（ハムストリングス）', 'カーフレイズ'],
    strategies: ['膝・股関節の伸展可動域の確保', '膝最終伸展域での大腿四頭筋強化', '下腿三頭筋の強化による立脚中期の脛骨コントロール'],
    exercises: ['quad_setting', 'tke', 'thomas_stretch', 'heel_raise'],
  },
  hip_ext_deficit: {
    title: '立脚後期の股関節伸展不足', category: '歩行',
    description: '立脚後期に股関節が十分に伸展しない状態。歩幅の短縮・推進力低下の主要因となります。',
    causes: ['股関節屈曲拘縮（腸腰筋・大腿直筋の短縮）', '大殿筋の筋力低下', '足関節背屈制限・下腿三頭筋の筋力低下（立脚後期への移行困難）', '体幹前傾姿勢・脊柱後弯'],
    checks: ['トーマステスト', '股関節伸展 ROM', '大殿筋 MMT（腹臥位）', '足関節背屈 ROM'],
    strategies: ['股関節前面組織の伸張', '大殿筋の強化と立位での股関節伸展の再学習', '立脚後期を意識した「後ろ脚で押し出す」歩行練習'],
    exercises: ['hip_flexor_stretch', 'bridge', 'hip_ext_standing', 'heel_raise'],
  },
  drop_foot: {
    title: '遊脚期の足関節背屈不足（下垂足傾向）', category: '歩行',
    description: '遊脚期につま先が下がり、床とのクリアランスが不足する状態。つまずき・転倒の大きなリスクで、分回しや鶏歩などの代償を引き起こします。',
    causes: ['前脛骨筋の筋力低下（腓骨神経麻痺、脳卒中、末梢神経障害）', '下腿三頭筋の痙縮・短縮', '足関節背屈可動域制限'],
    checks: ['前脛骨筋 MMT', '足関節背屈 ROM（膝伸展・屈曲位）', 'MAS（下腿三頭筋）', '感覚検査', '腓骨頭周囲の神経症状'],
    strategies: ['短下肢装具（AFO）・背屈補助の検討', '前脛骨筋の強化（必要に応じて電気刺激）', '下腿三頭筋の伸張による背屈可動域の確保', '遊脚期の股・膝屈曲を高めてクリアランスを確保'],
    exercises: ['toe_raise', 'calf_stretch', 'ankle_rom', 'swing_practice'],
  },
  forefoot_contact: {
    title: '初期接地が踵からでない（前足部・足底接地）', category: '歩行',
    description: '踵からの接地（ヒールロッカー）が消失し、足底全面または前足部から接地している状態。衝撃吸収と前方への重心移動が妨げられます。',
    causes: ['足関節背屈筋力低下・背屈制限', '下腿三頭筋の痙縮', '歩幅の短縮・すり足歩行（パーキンソン病など）', '膝伸展不足'],
    checks: ['前脛骨筋 MMT', '足関節背屈 ROM', 'MAS', '歩幅'],
    strategies: ['足関節背屈可動域と背屈筋力の確保', '踵からの接地を意識した歩幅拡大練習', '装具の検討'],
    exercises: ['toe_raise', 'calf_stretch', 'step_length_training', 'swing_practice'],
  },
  trunk_forward_lean: {
    title: '歩行時の体幹前傾', category: '歩行',
    description: '歩行中に体幹が前傾している状態。股関節伸展の不足や大腿四頭筋の筋力低下の代償、脊柱後弯による姿勢変化などが考えられます。',
    causes: ['脊柱後弯（円背）・胸椎の伸展制限', '股関節屈曲拘縮', '大殿筋・背筋群の筋力低下', '大腿四頭筋の筋力低下（重心を前方に置く代償）', '転倒恐怖感・視線の下方化', '歩行補助具の高さの不適合'],
    checks: ['壁-後頭間距離（円背）', 'トーマステスト', '背筋・殿筋 MMT', '杖・歩行器の高さ'],
    strategies: ['胸椎・股関節の伸展可動域の拡大', '背筋群・大殿筋の強化', '視線を前方に保つ歩行練習', '補助具の高さ調整'],
    exercises: ['thoracic_ext', 'back_extensor', 'hip_flexor_stretch', 'bridge'],
  },
  trunk_backward_lean: {
    title: '歩行時の体幹後傾', category: '歩行',
    description: '体幹を後方に反らして歩く状態。大殿筋の筋力低下の代償（大殿筋歩行）や、股関節屈曲制限などで生じます。',
    causes: ['大殿筋の筋力低下', '股関節屈曲可動域制限（固定術・拘縮）', '腹筋群の筋力低下'],
    checks: ['大殿筋 MMT', '股関節屈曲 ROM', '腹筋群 MMT'],
    strategies: ['大殿筋の強化', '体幹の中間位保持練習'],
    exercises: ['bridge', 'hip_ext_standing', 'trunk_stability'],
  },
  reduced_arm_swing: {
    title: '腕振りの減少', category: '歩行',
    description: '両側の腕振りが小さい状態。パーキンソン病などの運動減少、体幹回旋の低下、歩行速度の低下と関連します。',
    causes: ['体幹回旋可動域の低下', '歩行速度の低下', 'パーキンソニズム（運動減少・固縮）', 'バランス不安による上肢の固定'],
    checks: ['体幹回旋 ROM', 'UPDRS（該当時）', '歩行速度'],
    strategies: ['体幹回旋の可動性の改善', '腕振りを意識した歩行・ポールウォーキング'],
    exercises: ['arm_swing', 'trunk_rotation', 'metronome_gait'],
  },
  arm_swing_asym: {
    title: '腕振りの左右差', category: '歩行',
    description: '片側の腕振りが小さい状態。片麻痺の上肢、肩の疼痛、パーキンソン病の初期症状などで見られます。',
    causes: ['上肢の麻痺・痙縮', '肩関節の疼痛・可動域制限', 'パーキンソン病（一側優位の固縮）'],
    checks: ['上肢機能評価（Brunnstrom stage・FMA）', '肩関節 ROM・疼痛', '固縮の評価'],
    strategies: ['上肢・肩甲帯の可動性と自動運動の改善', '腕振りを意識した歩行'],
    exercises: ['arm_swing', 'trunk_rotation', 'pendulum'],
  },
  // ── 前額面
  trendelenburg: {
    title: '立脚時の対側骨盤下制（トレンデレンブルグ徴候）', category: '歩行・バランス',
    description: '片脚支持時に反対側の骨盤が下がる状態。立脚側の股関節外転筋（中殿筋）の筋力低下が主な原因です。',
    causes: ['立脚側の中殿筋・小殿筋の筋力低下', '変形性股関節症・人工股関節術後', '股関節の疼痛', '脚長差'],
    checks: ['股関節外転 MMT（側臥位）', '片脚立位でのトレンデレンブルグテスト', '股関節痛（NRS）', '棘果長・転子果長'],
    strategies: ['中殿筋の段階的な強化（非荷重 → 荷重位）', '片脚支持での骨盤水平保持の練習', '必要に応じて立脚側と反対の手での杖使用'],
    exercises: ['side_abd', 'standing_abd', 'side_step', 'sls_training'],
  },
  duchenne: {
    title: '立脚時の体幹の立脚側への傾斜（デュシェンヌ徴候）', category: '歩行・バランス',
    description: '片脚支持時に体幹を支持側へ傾けて重心を股関節に近づける代償。股関節外転筋の筋力低下や股関節痛（関節への負荷を減らす逃避）を示唆します。',
    causes: ['立脚側の股関節外転筋の筋力低下', '股関節痛（関節反力を減らす代償）', 'バランス能力の低下'],
    checks: ['股関節外転 MMT', '股関節痛', '片脚立位'],
    strategies: ['中殿筋の強化', '体幹をまっすぐ保った片脚支持の再学習（鏡でのフィードバック）', '疼痛がある場合は杖による免荷'],
    exercises: ['side_abd', 'standing_abd', 'sls_training', 'cognitive_feedback'],
  },
  dynamic_valgus: {
    title: '荷重時の膝外反（knee-in）', category: '歩行・下肢アライメント',
    description: '荷重時に膝が内側へ入る状態。膝関節（内側側副靭帯・膝蓋大腿関節）へのストレスや前十字靭帯損傷のリスク因子です。',
    causes: ['股関節外転・外旋筋（中殿筋・大殿筋）の筋力低下', '足部の過回内（扁平足）', '股関節内旋・内転の過剰', '大腿四頭筋・体幹の協調性低下', '変形性膝関節症（外反型）'],
    checks: ['股関節外転・外旋 MMT', '足部アライメント（Navicular drop・Leg-heel alignment）', '片脚スクワットテスト', '膝 X 線所見（外反変形）'],
    strategies: ['股関節外転・外旋筋の強化', '膝とつま先の向きをそろえる荷重練習（フィードバック）', '足部内在筋の強化・インソールの検討'],
    exercises: ['clam', 'side_abd', 'knee_in_correction', 'foot_intrinsic'],
  },
  varus_thrust: {
    title: '荷重時の膝内反（ラテラルスラスト）', category: '歩行・下肢アライメント',
    description: '荷重時に膝が外側へ動揺する状態。内側型変形性膝関節症に多く、膝内側への負荷を増大させ進行のリスクとなります。',
    causes: ['内側型変形性膝関節症（O脚）', '大腿四頭筋の筋力低下', '膝外側支持組織の弛緩', '股関節外転筋の筋力低下'],
    checks: ['FTA（大腿脛骨角）', '大腿四頭筋 MMT', '膝の不安定性テスト', '膝痛（NRS）'],
    strategies: ['大腿四頭筋・股関節外転筋の強化', '外側楔状足底板・膝装具の検討', '膝関節への負荷管理（体重管理・杖）'],
    exercises: ['quad_setting', 'slr', 'side_abd', 'mini_squat'],
  },
  wide_base: {
    title: '歩隔の拡大（ワイドベース歩行）', category: '歩行・バランス',
    description: '左右の足の間隔が広い状態。支持基底面を広げてバランスを補う代償であり、側方バランスの低下を示唆します。',
    causes: ['小脳性運動失調', '深部感覚障害（脊髄性失調）', '前庭機能障害', '股関節外転筋の筋力低下', '転倒恐怖感'],
    checks: ['協調性検査（指鼻試験・踵膝試験）', 'ロンベルグ試験', '深部感覚', 'BBS・Mini-BESTest'],
    strategies: ['側方バランス能力の改善', '支持基底面を段階的に狭めたバランス練習', '安全性の確保（補助具の検討）'],
    exercises: ['tandem', 'line_walking', 'weight_shift', 'sls_training'],
  },
  narrow_base: {
    title: '歩隔の狭小化（はさみ足傾向）', category: '歩行・バランス',
    description: '足が身体の正中線に近づき、交差しそうな状態。側方への不安定性・つまずきのリスクがあります。',
    causes: ['股関節内転筋の痙縮（脳性麻痺・脳卒中など）', '股関節外転筋の筋力低下', '視覚的な歩行路の制約'],
    checks: ['股関節内転筋 MAS', '股関節外転 ROM・MMT'],
    strategies: ['股関節内転筋の伸張・外転筋の強化', 'ライン歩行による歩隔の確保'],
    exercises: ['line_walking', 'side_abd', 'side_step'],
  },
  lateral_sway: {
    title: '体幹・骨盤の側方動揺の増大', category: '歩行・バランス',
    description: '歩行中に身体が左右に大きく揺れる状態。股関節外転筋の筋力低下やバランス障害、ワイドベースと関連します。',
    causes: ['両側股関節外転筋の筋力低下', 'バランス障害（小脳・感覚）', '歩隔の拡大', '体幹の安定性低下'],
    checks: ['股関節外転 MMT', 'BBS', '片脚立位時間'],
    strategies: ['股関節外転筋・体幹の安定性の強化', '左右への重心移動のコントロール練習'],
    exercises: ['side_step', 'standing_abd', 'trunk_stability', 'weight_shift'],
  },
  // ── 起立・着座
  slow_5sts: {
    title: '5回立ち上がりテストの遅延', category: '起立・着座',
    description: '5回立ち上がり時間が長い状態。下肢筋力・動作能力の低下を示し、12秒以上は転倒リスク・サルコペニア（AWGS 2019）の基準に該当します。',
    causes: ['下肢伸展筋（大腿四頭筋・大殿筋）の筋力低下', '起立動作パターンの不良（体幹前傾不足など）', 'バランス能力の低下', '持久力の低下'],
    checks: ['30秒椅子立ち上がりテスト（CS-30）', '膝伸展筋力（HHD）', '握力', 'TUG'],
    strategies: ['下肢伸展筋の筋力強化（漸増負荷）', '効率的な起立動作パターンの再学習'],
    exercises: ['sts_training', 'mini_squat', 'bridge', 'step_up'],
  },
  slow_rise: {
    title: '立ち上がり（離殿〜立位）の遅延', category: '起立・着座',
    description: '離殿してから立位になるまでに時間がかかる状態。下肢伸展相の筋力・パワー不足を示唆します。',
    causes: ['大腿四頭筋・大殿筋の筋力（パワー）低下', '膝・股関節の疼痛', '前方への重心移動の不足'],
    checks: ['膝伸展筋力', 'CS-30', '疼痛'],
    strategies: ['下肢伸展筋のパワー（素早い立ち上がり）練習', '座面高を調整した反復練習'],
    exercises: ['sts_training', 'mini_squat', 'step_up'],
  },
  insufficient_trunk_flex: {
    title: '離殿時の体幹前傾不足', category: '起立・着座',
    description: '立ち上がる際に体幹が十分に前傾せず、重心が後方に残る状態。離殿が困難になり、後方への転倒や上肢での引き上げにつながります。',
    causes: ['動作パターンの誤学習・後方への転倒恐怖', '股関節屈曲可動域の制限', '体幹・骨盤の前傾を作れない（骨盤後傾位・円背）', '足関節背屈制限（足部を引けない）'],
    checks: ['股関節屈曲 ROM', '座位での骨盤前後傾の可否', '足関節背屈 ROM'],
    strategies: ['「お辞儀をしてから立つ」前方重心移動の再学習', '座位での骨盤前傾・リーチ練習', '足部を引いた準備姿勢の徹底'],
    exercises: ['forward_lean_sts', 'foot_position_sts', 'reach_training', 'sts_training'],
  },
  excessive_trunk_flex: {
    title: '離殿時の体幹前傾の過大', category: '起立・着座',
    description: '体幹を大きく前傾させて立ち上がる状態。膝伸展筋力の不足を股関節伸展筋で代償するパターンであり、立位への移行で前方へのふらつきを招くことがあります。',
    causes: ['大腿四頭筋の筋力低下（膝の負担を避ける代償）', '膝関節痛', '大殿筋による代償的な動作'],
    checks: ['膝伸展筋力', '膝痛', '体幹伸展筋力'],
    strategies: ['大腿四頭筋の強化', '体幹を起こしながら膝を伸ばすタイミングの練習', '座面を高くして段階的に'],
    exercises: ['quad_setting', 'mini_squat', 'sts_training', 'eccentric_sit'],
  },
  feet_forward: {
    title: '起立時に足部が前方に位置', category: '起立・着座',
    description: '足を膝より前方に置いたまま立ち上がっている状態。支持基底面に重心を移すために体幹の大きな前傾や上肢の支えが必要になります。',
    causes: ['動作方法の誤学習', '足関節背屈・膝屈曲可動域の制限', '座面の高さ・形状の不適合'],
    checks: ['膝屈曲 ROM', '足関節背屈 ROM', '椅子の高さ'],
    strategies: ['足部を引き込んだ準備姿勢の指導（環境に目印）', '可動域制限があれば ROM 練習を併用'],
    exercises: ['foot_position_sts', 'ankle_rom', 'knee_flex_rom', 'forward_lean_sts'],
  },
  incomplete_stand_knee: {
    title: '立位で膝が伸びきらない', category: '起立・着座',
    description: '立ち上がり完了時に膝屈曲位が残る状態。膝屈曲拘縮や大腿四頭筋の最終伸展域の筋力低下を示唆します。',
    causes: ['膝関節屈曲拘縮', '大腿四頭筋の筋力低下（エクステンションラグ）', 'ハムストリングスの短縮', '股関節屈曲拘縮'],
    checks: ['膝伸展 ROM（自動・他動の差）', '大腿四頭筋 MMT', 'トーマステスト'],
    strategies: ['膝伸展可動域の確保', '最終伸展域の大腿四頭筋強化'],
    exercises: ['quad_setting', 'tke', 'thomas_stretch'],
  },
  incomplete_stand_hip: {
    title: '立位で体幹前傾（股関節屈曲）が残る', category: '起立・着座',
    description: '立ち上がり完了時に股関節の伸展が不十分で、前傾姿勢のままの状態。',
    causes: ['股関節屈曲拘縮', '大殿筋・背筋群の筋力低下', '脊柱後弯', 'バランス不安'],
    checks: ['トーマステスト', '大殿筋・背筋 MMT', '立位姿勢評価'],
    strategies: ['股関節伸展可動域と大殿筋の強化', '立位の最終局面で「骨盤を前に・胸を張る」意識'],
    exercises: ['hip_flexor_stretch', 'bridge', 'hip_ext_standing', 'thoracic_ext'],
  },
  hand_support: {
    title: '起立時の上肢支持への依存', category: '起立・着座',
    description: '離殿時に手を大腿や座面について立ち上がっている状態。下肢筋力の不足を上肢で補っている可能性があります。',
    causes: ['下肢伸展筋の筋力低下', '前方への重心移動の不足', 'バランス不安'],
    checks: ['腕組みでの起立の可否', '膝伸展筋力', 'CS-30'],
    strategies: ['座面を高くして腕組みでの起立を練習し、段階的に低くする', '下肢伸展筋の強化'],
    exercises: ['sts_training', 'forward_lean_sts', 'mini_squat', 'bridge'],
  },
  poor_eccentric: {
    title: '着座時の制御不良（ドスンと座る）', category: '起立・着座',
    description: '座る動作が速く、勢いよく座面に落ちる状態。大腿四頭筋の遠心性収縮の低下を示し、圧迫骨折や転倒のリスクとなります。',
    causes: ['大腿四頭筋・大殿筋の遠心性筋力の低下', '後方への重心移動の制御不良', '視覚的確認の不足'],
    checks: ['ゆっくり着座の可否', '膝伸展筋力', '骨粗鬆症の有無'],
    strategies: ['遠心性収縮による着座のコントロール練習', '体幹前傾を保ったまま座る動作の学習'],
    exercises: ['eccentric_sit', 'mini_squat', 'sts_training'],
  },
  segmented_rise: {
    title: '起立動作の分節化（途中で止まる）', category: '起立・着座',
    description: '体幹前傾（屈曲相）と下肢伸展（伸展相）が連続せず、途中で一旦止まってから立ち上がる状態。運動量（モメンタム）を利用できず、より大きな筋力が必要になります。',
    causes: ['離殿のタイミングの不良', '下肢筋力の低下', '転倒恐怖感', '運動開始の遅延（パーキンソン病など）'],
    checks: ['起立動作の相分析', 'FES-I', '下肢筋力'],
    strategies: ['リズム（「1・2・3で立つ」）を用いた連続的な起立練習', '前方への重心移動と離殿のタイミング練習'],
    exercises: ['forward_lean_sts', 'sts_training', 'cognitive_feedback'],
  },
  // ── バランス
  short_sls: {
    title: '片脚立位保持時間の短縮', category: 'バランス',
    description: '片脚立位の保持時間が短い状態。開眼片脚立位15秒未満は運動器不安定症の基準、5秒未満は転倒の高リスクとされます。',
    causes: ['股関節外転筋・足関節周囲筋の筋力低下', '足底・深部感覚の低下', '前庭・視覚機能の低下', '注意・恐怖感'],
    checks: ['BBS・Mini-BESTest', '股関節外転 MMT', '足底感覚・位置覚', 'FRT（ファンクショナルリーチ）'],
    strategies: ['支持物を用いた段階的な片脚立位練習', '股関節外転筋・足関節周囲筋の強化', '感覚入力を変化させたバランス練習'],
    exercises: ['sls_training', 'standing_abd', 'heel_raise', 'tandem'],
  },
  large_sway: {
    title: '片脚立位中の体幹動揺の増大', category: 'バランス',
    description: '片脚立位中に体幹が大きく揺れる状態。姿勢制御（足関節・股関節戦略）の不良を示唆します。',
    causes: ['足関節周囲筋の筋力・協調性の低下（足関節戦略の不良）', '股関節周囲筋の筋力低下', '体性感覚の低下', '体幹の安定性低下'],
    checks: ['重心動揺計', 'BBS', '足関節 MMT', '深部感覚'],
    strategies: ['足関節戦略・股関節戦略の練習', '体幹安定化と下肢の協調性向上'],
    exercises: ['sls_training', 'trunk_stability', 'foot_intrinsic', 'reach_training'],
  },
  arm_compensation: {
    title: '上肢を広げてバランスを保持', category: 'バランス',
    description: '片脚立位中に腕を広げて重心を調整している状態。下肢・体幹でのバランス制御が不十分な可能性があります。',
    causes: ['下肢・体幹の姿勢制御能力の低下', '股関節戦略への依存'],
    checks: ['腕組みでの片脚立位', 'BBS'],
    strategies: ['上肢を体側・腕組みで固定した状態でのバランス練習'],
    exercises: ['sls_training', 'trunk_stability', 'tandem'],
  },
  // ── スクワット
  shallow_squat: {
    title: 'しゃがみ込みが浅い', category: 'スクワット',
    description: 'スクワットの深さが不十分な状態。可動域・筋力・疼痛・恐怖感のいずれかが制限因子となっています。',
    causes: ['膝・股関節・足関節の可動域制限', '大腿四頭筋・殿筋群の筋力低下', '膝痛', '後方への転倒恐怖'],
    checks: ['膝・股関節屈曲 ROM', '足関節背屈 ROM', '膝痛', '筋力'],
    strategies: ['制限因子（ROM・筋力・疼痛）を特定し、段階的に深さを拡大'],
    exercises: ['mini_squat', 'ankle_rom', 'knee_flex_rom', 'sts_training'],
  },
  lateral_shift: {
    title: 'しゃがみ込み時の骨盤の側方偏位（片側への荷重回避）', category: 'スクワット',
    description: '両脚で行う動作でも、骨盤が片側に寄り一方の下肢へ多く荷重している状態。反対側下肢の筋力低下・疼痛・感覚障害による荷重回避が考えられます。',
    causes: ['偏位と反対側下肢の筋力低下', '偏位と反対側下肢の疼痛', '麻痺側への荷重の不安・感覚障害', '脚長差・股関節可動域の左右差'],
    checks: ['荷重率（体重計2台）', '左右の下肢筋力', '疼痛', '股関節 ROM の左右差'],
    strategies: ['均等荷重の意識づけ（鏡・体重計でのフィードバック）', '荷重の少ない側の下肢強化'],
    exercises: ['weight_shift', 'cognitive_feedback', 'mini_squat', 'step_up'],
  },
  pelvic_obliquity: {
    title: '骨盤の側方傾斜', category: 'スクワット',
    description: 'しゃがみ込み時に骨盤が左右に傾く状態。股関節周囲筋のアンバランスや脚長差が考えられます。',
    causes: ['股関節外転筋の左右差', '脚長差', '股関節可動域の左右差', '腰方形筋などの体幹筋のアンバランス'],
    checks: ['棘果長', '股関節 ROM・MMT の左右差', '立位姿勢（骨盤の高さ）'],
    strategies: ['左右均等の股関節筋力の確保', '骨盤水平を意識した動作練習'],
    exercises: ['side_abd', 'standing_abd', 'cognitive_feedback'],
  },
  trunk_lateral_lean: {
    title: '体幹の側屈（側方への代償）', category: 'スクワット',
    description: '動作中に体幹が側方に傾く状態。片側下肢の負荷を減らす代償や体幹筋のアンバランスを示唆します。',
    causes: ['片側下肢の筋力低下・疼痛', '体幹筋のアンバランス', '側弯'],
    checks: ['体幹側屈 ROM', '下肢筋力の左右差'],
    strategies: ['体幹を正中位に保つ動作練習', '下肢筋力の左右差の改善'],
    exercises: ['trunk_stability', 'weight_shift', 'cognitive_feedback'],
  },
  // ── 上肢
  limited_elevation: {
    title: '上肢挙上の可動域制限', category: '上肢',
    description: '上肢の最大挙上角度が小さい状態。洗髪・更衣・高所へのリーチなどの ADL に影響します。',
    causes: ['肩関節周囲炎・関節包の拘縮', '腱板損傷・インピンジメント', '肩甲骨の上方回旋不足（前鋸筋・僧帽筋の機能低下）', '胸椎後弯（円背）', '片麻痺による筋力低下・痙縮', '疼痛'],
    checks: ['肩関節 ROM（自動・他動）', 'ペインフルアークサイン', 'インピンジメントテスト（Neer, Hawkins）', '肩甲上腕リズム', 'MMT（三角筋・腱板）'],
    strategies: ['他動・自動介助運動による可動域の改善', '肩甲骨の上方回旋の促通', '腱板機能の改善と疼痛管理', '胸椎伸展可動性の確保'],
    exercises: ['pendulum', 'wand_ex', 'wall_slide', 'thoracic_ext'],
  },
  shrug: {
    title: '挙上時の肩すくめ（肩甲帯挙上の代償）', category: '上肢',
    description: '上肢挙上時に肩甲骨が過度に挙上する状態（シュラッグサイン）。腱板機能不全や肩甲上腕関節の可動域制限を、上部僧帽筋で代償しています。',
    causes: ['腱板の筋力低下・損傷', '肩甲上腕関節の可動域制限（拘縮）', '前鋸筋・下部僧帽筋の機能低下', '上部僧帽筋の過活動'],
    checks: ['シュラッグサイン', '腱板 MMT', '肩甲上腕関節の他動 ROM', '肩甲骨の動き（SDT）'],
    strategies: ['肩甲骨を下制位に保ったままでの挙上練習', '腱板・前鋸筋・下部僧帽筋の強化', '肩甲上腕関節の可動域改善'],
    exercises: ['scap_setting', 'serratus_punch', 'cuff_er', 'wall_slide'],
  },
  elbow_compensation: {
    title: '挙上時の肘屈曲', category: '上肢',
    description: '上肢挙上時に肘が曲がる状態。長いレバーアームを避ける代償や、肘伸展制限・屈筋の痙縮が考えられます。',
    causes: ['肩関節周囲筋の筋力低下（負荷軽減の代償）', '肘屈筋の痙縮・共同運動パターン（片麻痺）', '肘伸展可動域制限'],
    checks: ['肘関節 ROM', 'MAS（肘屈筋）', 'Brunnstrom stage'],
    strategies: ['肘伸展位を保った挙上（負荷を下げて）', '肘伸展可動域と上腕三頭筋の強化'],
    exercises: ['elbow_rom', 'wand_ex', 'task_reach'],
  },
  trunk_compensation: {
    title: '挙上時の体幹代償（側屈・伸展）', category: '上肢',
    description: '上肢を挙げる際に体幹を傾けたり反らしたりして、見かけ上の挙上角度を補っている状態。',
    causes: ['肩関節の可動域制限', '肩周囲筋の筋力低下', '体幹の安定性低下'],
    checks: ['座位での体幹固定下の肩 ROM', '体幹の安定性'],
    strategies: ['体幹を固定した状態（背臥位・壁を背にした座位）での挙上練習', '代償の出ない範囲での自動運動'],
    exercises: ['wand_ex', 'wall_slide', 'trunk_stability', 'cognitive_feedback'],
  },
  elevation_asym: {
    title: '上肢挙上の左右差', category: '上肢',
    description: '左右の挙上角度に差がある状態。患側の肩関節・肩甲帯の機能低下を示唆します。',
    causes: ['患側の肩関節可動域制限', '患側の筋力低下・麻痺', '疼痛'],
    checks: ['左右の肩関節 ROM・MMT', '疼痛'],
    strategies: ['患側の可動域・筋力の改善', '両手動作による患側の使用促進'],
    exercises: ['wand_ex', 'wall_slide', 'posterior_stretch', 'task_reach'],
  },
};

export const SEVERITY = { 1: '軽度', 2: '中等度', 3: '重度' };
const SIDE_JA = { L: '左', R: '右' };

/** 問題点から改善方針・訓練プログラムを組み立てる */
export function buildPlan(findings, { affected } = {}) {
  const problems = findings.map((f) => {
    const kb = KB[f.id] || { title: f.id, description: '', causes: [], checks: [], strategies: [], exercises: [] };
    return { ...f, ...kb, sideLabel: f.side ? SIDE_JA[f.side] : '', severityLabel: SEVERITY[f.severity] || '' };
  });
  // 訓練の優先度スコア: 関連する問題の重症度の合計
  const exScore = new Map();
  for (const p of problems) {
    p.exercises.forEach((key, rank) => {
      const cur = exScore.get(key) || { score: 0, problems: [], sides: new Set() };
      cur.score += p.severity * (1 - rank * 0.15) + (p.isAffected ? 0.5 : 0);
      cur.problems.push(p.sideLabel ? `${p.title}（${p.sideLabel}）` : p.title);
      if (p.side) cur.sides.add(p.side);
      exScore.set(key, cur);
    });
  }
  const program = [...exScore.entries()]
    .map(([key, v]) => ({ key, ...EX[key], score: v.score, problems: [...new Set(v.problems)], sides: [...v.sides].map((s) => SIDE_JA[s]) }))
    .filter((e) => e.name)
    .sort((a, b) => b.score - a.score);
  const strategies = [];
  for (const p of problems) for (const s of p.strategies) if (!strategies.includes(s)) strategies.push(s);
  let summary;
  if (!problems.length) summary = '解析した範囲では、基準値から大きく外れる項目は検出されませんでした。現在の機能の維持と、より高い難易度の課題での評価を検討してください。';
  else {
    const top = problems.slice(0, 3).map((p) => `${p.title}${p.sideLabel ? `（${p.sideLabel}）` : ''}`);
    summary = `主な問題点は「${top.join('」「')}」です。`;
    const causesCount = new Map();
    problems.forEach((p) => p.causes.slice(0, 3).forEach((c) => causesCount.set(c, (causesCount.get(c) || 0) + p.severity)));
    const topCauses = [...causesCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
    summary += ` 共通する背景要因として「${topCauses.join('」「')}」などが考えられます。追加評価で原因を確認した上で、優先度の高い訓練から実施してください。`;
    if (affected === 'L' || affected === 'R') {
      const n = problems.filter((p) => p.isAffected).length;
      if (n) summary += ` 患側（${SIDE_JA[affected]}）に関連する問題点は ${n} 項目です。`;
    }
  }
  return { problems, program, strategies, summary };
}
