/*
 * texts.js — 画面に出る文章（IMPROVE_simul）
 *   チュートリアルとステージの名前・目標・シナリオの文・ヒント・クリアと負けの文、決め手の表示名、
 *   「合体！」などの表示、展示で遊ぶ人が読む操作の案内をここにまとめる。
 *   画面の「文章」パネルで書き換えて「保存」すると、このファイルがまるごと書き直される（手で書き換えてもよい）。
 *
 *   stages.<ステージ>.scenes: きっかけごとの文の並び。キーは
 *     start（ステージの始め）／turn:N（Nターン目の始め）／stance・stance:<魔法>（構えたとき。1人ずつでは撃ったとき）／
 *     beforeFire（発動の前）／finisher・finisher:<決め手の名前>（決め手が起きたとき）／enemyIntent（敵が予告したとき）／
 *     win（クリア）／lose（負け）／retry（やり直し）
 *   1行は { who: 話す人（空でもよい）, text: 文, mode: "both" 両方 | "simul" 一斉だけ | "single" 1人ずつだけ }
 *   決め手の内部の名前（ルールが使うキー）は変えない。finishers に持つのは表示名だけ。
 *   plays: プレイ集（開発モードの一覧・「この攻略を保存する」・映像用に流す画面）の文。{0}・{1} は、名前や数が入る所
 *   savedAt: 保存した日時（画面に残っている書き換えより新しいかを見る）。手で書き換えたら、ここも今の日時にする
 */
(function (root) {
  var TEXTS = {
    "savedAt": "2026-10-31 01:55:00",
    "ui": {
      "turnMode": "ターンの形",
      "turnModeSimul": "一斉に発動",
      "turnModeSingle": "1人ずつ",
      "stance": "構える",
      "shoot": "撃つ",
      "wait": "待機",
      "fire": "発動",
      "midSkip": "スキップ",
      "endTurn": "ターン終了",
      "combo": "合体！",
      "chain": " → ",
      "order": "発動の順番",
      "orderLast": "最後（動かせない）",
      "pickAlly": "味方をクリックして選ぶ",
      "guideSingle": "緑のマスを押すと移動 → 十字の矢印で向き → 「撃つ」。◆ ＝ そこから決め手が起きる",
      "guideSimul": "緑のマスを押すと移動 → 十字の矢印で向き（すぐ変わる）。撃たないなら「待機」。発動まで何度でも直せる。◆ ＝ そこで構えると決め手が起きる",
      "readyToFire": "みんな構えている。動かし直すなら味方を押す。順番を確かめて、右下の「発動」",
      "notReady": "まだ構えていない味方がいます（「魔法」か「待機」）",
      "goal": "目標",
      "retry": "やり直す",
      "howtoTitle": "あそびかた",
      "howto": [
        {
          "who": "",
          "text": "味方を選ぶ：味方をクリックします。",
          "mode": "both"
        },
        {
          "who": "",
          "text": "動く：緑のマスをクリックすると、そこへ動きます。やめたいときは、元のマスをクリック。",
          "mode": "both"
        },
        {
          "who": "",
          "text": "構える：十字の矢印で向きを決めて「魔法」。撃たないときは「待機」。",
          "mode": "both"
        },
        {
          "who": "",
          "text": "発動：全員が構えると、右下の「発動」を押せます。",
          "mode": "both"
        },
        {
          "who": "",
          "text": "進める：迷ったら右下のボタン。クリアしたあとも、ここを押すと先へ進みます。",
          "mode": "both"
        },
        {
          "who": "",
          "text": "困ったら：「1手戻す」でひとつ前に戻れます。マスをクリックすると、そのマスのことが左上に出ます。",
          "mode": "both"
        }
      ],
      "howtoStart": "はじめる",
      "exFire": "魔法の出し方",
      "exFireStep": "ターンの終わりに1段ずつ",
      "exFireChain": "ターンの終わりにつながる",
      "exFireInstant": "撃った瞬間に発動",
      "exFireNote": "切り替えると頭からやり直す",
      "exMission": "ミッション",
      "exMissionDone": "ミッション達成！",
      "exPreviewNote": "盤面の点線が、魔法の届く形。何が起きるかは、撃ってのお楽しみ",
      "sealReady": "村への道をふさいだ！ 右下の「クリアする」を押す",
      "sealWin": "クリアする",
      "exNext": "右下の「次へ」で先へ進む",
      "cellInfoIdle": "マスを押すと、ここにそのマスの情報",
      "cantShoot": "宝を持つので撃てない",
      "dirCenter": "向き",
      "next": "次へ"
    },
    "finishers": {
      "燃え広がり": "火×風",
      "桜吹雪": "山×火×風",
      "感電": "水×雷",
      "凍結": "水×氷",
      "噴火": "山×火（溶岩）",
      "火の渦": "風×火",
      "センタクキ": "風×火×水",
      "火炎竜巻": "旋風×水×火",
      "オバケヤシキ": "森×闇×火",
      "火山": "山×火"
    },
    "stages": {
      "tut1": {
        "name": "① 重ねる",
        "goal": "仲間の風に火を重ねて、敵を倒す【仮】",
        "hint": {
          "simul": "",
          "single": ""
        },
        "win": "",
        "lose": "",
        "scenes": {
          "start": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            },
            {
              "who": "",
              "text": "仲間の風が来るマスに火を構えて、右下の「発動」を押そう【仮】",
              "mode": "simul"
            },
            {
              "who": "",
              "text": "仲間の風が来るマスに、火を撃とう【仮】",
              "mode": "single"
            }
          ],
          "win": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ],
          "lose": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ],
          "retry": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ]
        }
      },
      "tut2": {
        "name": "② 2人で守る",
        "goal": "山と水で道をふさいで、村を守る【仮】",
        "hint": {
          "simul": "構える順番を変えると…？",
          "single": "山に向かって水を撃つと…？"
        },
        "win": "",
        "lose": "",
        "scenes": {
          "start": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            },
            {
              "who": "",
              "text": "山と水を構えて、順番を決めてから、右下の「発動」を押そう【仮】",
              "mode": "simul"
            },
            {
              "who": "",
              "text": "山と水で、村への道をふさごう【仮】",
              "mode": "single"
            }
          ],
          "win": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ],
          "lose": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ],
          "retry": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ]
        }
      },
      "ex3": {
        "name": "③ 3人でつなぐ",
        "goal": "山 → 火山 → 桜吹雪。3人の魔法をつないで、ボスと取り巻きをまとめて吹き飛ばす【仮】",
        "hint": {
          "simul": "",
          "single": ""
        },
        "win": "",
        "lose": "",
        "missions": {
          "volcano": "火山を作る"
        },
        "scenes": {
          "start": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            },
            {
              "who": "",
              "text": "山の魔法で十字の山を作ろう。敵のいない所でいい【仮】",
              "mode": "both"
            }
          ],
          "hint:noMountain": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            },
            {
              "who": "",
              "text": "まずは山の魔法で、どこかに大きな山を作ってみよう【仮】",
              "mode": "both"
            }
          ],
          "mission": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ],
          "hint:noSakura": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            },
            {
              "who": "",
              "text": "火山に、風を当てたら…？【仮】",
              "mode": "both"
            }
          ],
          "finisher:桜吹雪": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ],
          "retry": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            },
            {
              "who": "",
              "text": "倒れても大丈夫。もう一度、頭から【仮】",
              "mode": "both"
            }
          ],
          "win": [
            {
              "who": "",
              "text": "（ここに文章）",
              "mode": "both"
            }
          ]
        }
      }
    },
    "run": {
      "again": "タイトルへ",
      "back": "戻る",
      "battlesLabel": "戦闘",
      "boss": "ボス",
      "brought": "連れていった",
      "challenge": "挑む",
      "choices": "択",
      "choose": "連れていく仲間を選ぶ",
      "clear": "1周クリア！",
      "close": "閉じる（いつもの画面へ）",
      "done": "クリア",
      "easy": "簡単な寄り道",
      "enemies": "敵",
      "fail": "1周が終わった",
      "failed": "失敗",
      "giveUp": "諦める",
      "giveUpConfirm": "この戦闘を諦めますか？（負けになる）",
      "go": "出発",
      "joined": "の仲間が加わる",
      "key": "キークエスト",
      "keyLast": "これを倒すと1周クリア",
      "keyNext": "クリアすると次の章へ",
      "level": "段",
      "locked": "寄り道の回数を使い切った",
      "mission": "お題",
      "newMagic": "新しい魔法",
      "noCandidate": "強化できる方向がもうない",
      "notOwned": "まだ持っていない",
      "notOwnedNote": "（色の薄い魔法は、まだ持っていない）",
      "party": "パーティ",
      "partyNote": "強化は「どの魔法の、どの方向の、何段目か」。効果は仮（直撃の威力など）。",
      "pickMode": "進行の形を選んで、1周を始める",
      "pickUpgrade": "強化を1つ選ぶ",
      "powerShort": "直撃",
      "quest": "クエスト制",
      "questNote": "拠点のボードから、次にやるクエストを自分で選ぶ。寄り道は章ごとに2回まで",
      "receive": "受け取る",
      "recommend": "おすすめ",
      "resLose": "負け",
      "resWin": "勝ち",
      "resume": "続きから",
      "reward": "報酬",
      "rich": "おいしい寄り道",
      "sidesLeft": "寄り道できる回数",
      "stage": "ステージ制",
      "stageLabel": "ステージ",
      "stageNote": "決まった順にステージを進む。分かれ道はない",
      "take": "受ける",
      "teamHint": "人。選んだ順に ①②③ の場所に立つ",
      "teamNote": "強化の候補は、連れていった仲間の魔法からしか出ない。",
      "title": "進行モック",
      "titleNote": "最初の仲間は草・火・風の3人。戦闘に勝つと、連れていった仲間の魔法から強化を1つ選ぶ。最後のボスを倒すとクリア。",
      "toBoard": "拠点へ戻る",
      "toResult": "1周の結果へ",
      "toReward": "報酬へ",
      "turnsTotal": "ターンの合計",
      "turnsUnit": "ターン",
      "upgradeLabel": "強化",
      "upgradePicks": "強化の候補",
      "win": "勝った！"
    },
    "plays": {
      "homeBtn": "プレイ集",
      "homeBtnTitle": "クリアした攻略を流す（見ているだけで楽しいかの確かめ・映像用）",
      "kindTut": "チュートリアル",
      "kindAll": "みんなのステージ",
      "kindMine": "自分のステージ",
      "whyLoading": "共有の置き場所を読み込み中…",
      "whyOffline": "{0}（チュートリアル・みんなのステージの記録は、つながると出ます・保存できます）",
      "whyOld": "共有の置き場所がまだ古いので、チュートリアル・みんなのステージの記録は保存できません（公開すると使えます。node tests/serve.js で開けば手元で試せます）",
      "cantKeep": "このブラウザに残せません",
      "save": "★ この攻略を保存する",
      "saved": "保存した ✓",
      "saveTitle": "プレイ集に保存する（開発の最初の画面の「プレイ集」で流せる）",
      "savedTitle": "プレイ集に「{0}」として保存した",
      "cantSave": "保存できません: {0}",
      "noStage": "ステージが見つからないので、保存できません",
      "notClear": "この攻略は、頭から流し直すとクリアになりませんでした（{0}）。保存しません",
      "askName": "記録の名前（プレイ集に出る）",
      "defaultName": "{0}・{1}ターン",
      "noName": "名前なし",
      "saveFailed": "保存できませんでした: {0}",
      "savedSay": "プレイ集に「{0}」を保存しました",
      "missing": "ステージが見つからない",
      "cantBuild": "盤面を作れない",
      "title": "プレイ集",
      "lead": "クリアした攻略を流す（見ているだけで楽しいかの確かめ・映像用）",
      "order": "順番",
      "seq": "順番どおり",
      "random": "ランダム",
      "end": "最後まで",
      "stop": "止まる",
      "loop": "頭に戻ってループ",
      "speed": "速さ",
      "playSel": "▶ 選んだものを流す（{0}）",
      "playAll": "▶ 全部流す（{0}）",
      "clearSel": "選ぶのをやめる",
      "note": "流している間は、マウスを動かすと「■ 止める」が出ます（Esc でも止まる）。⚠ の記録は、まとめて流すときは外します。",
      "empty": "まだありません。ステージをクリアしたら、上のバーの「★ この攻略を保存する」で増えます。",
      "back": "一覧に戻る",
      "pick": "選ぶ",
      "turns": "{0}ターン",
      "ok": "✓ クリア",
      "drifted": "⚠ {0}",
      "playOne": "この記録だけ流す",
      "playDrift": "どこでずれるかを見る",
      "rename": "名前",
      "del": "消す",
      "groupMissing": "・ステージが見つからない",
      "playGroup": "▶ このステージ（{0}）",
      "askRename": "記録の名前",
      "renameFailed": "名前を変えられませんでした: {0}",
      "confirmDel": "記録「{0}」を消します。元に戻せません。",
      "confirmDelAll": "⚠ どのパソコンのプレイ集からも消えます。",
      "confirmDelAsk": "消しますか？",
      "delFailed": "消せませんでした: {0}",
      "nothing": "流せる記録がありません",
      "stopBtn": "■ 止める",
      "speedLabel": "速さ",
      "nowPlaying": "▶ {0}「{1}」",
      "ended": "おわり（Esc で一覧へ）",
      "drift": "記録とずれました",
      "driftNoClear": "最後まで流してもクリアにならない",
      "driftOp": "{0}ターン目で打てない手がある（{1}）",
      "noAlly": "味方がいない"
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = TEXTS;
  else root.TEXTS = TEXTS;
})(this);
