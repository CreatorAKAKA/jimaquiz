
export interface SuikanjiTarget {
  word: string
  reading: string
  meaning: string
  recipes: {
    components: [string, string]
    result: string
  }[]
  droppable: string[]
  radii: Record<string, number>
  fragments?: Record<string, {
    operator: string
    components: string[]
  }>
}

export const targets: SuikanjiTarget[] =
[
  {
    "word": "憂鬱",
    "reading": "ゆううつ",
    "meaning": "Gloom; melancholy",
    "recipes": [
      {
        "components": [
          "一",
          "日"
        ],
        "result": "百"
      },
      {
        "components": [
          "百",
          "冖"
        ],
        "result": "@yu_top"
      },
      {
        "components": [
          "@yu_top",
          "心"
        ],
        "result": "㥑"
      },
      {
        "components": [
          "凵",
          "𠂭"
        ],
        "result": "𠚍"
      },
      {
        "components": [
          "㥑",
          "夂"
        ],
        "result": "憂"
      },
      {
        "components": [
          "𠚍",
          "匕"
        ],
        "result": "鬯"
      },
      {
        "components": [
          "木",
          "缶"
        ],
        "result": "@top_pair"
      },
      {
        "components": [
          "@top_pair",
          "木"
        ],
        "result": "@top"
      },
      {
        "components": [
          "@top",
          "冖"
        ],
        "result": "@top_cover"
      },
      {
        "components": [
          "鬯",
          "彡"
        ],
        "result": "@bottom"
      },
      {
        "components": [
          "@top_cover",
          "@bottom"
        ],
        "result": "鬱"
      },
      {
        "components": [
          "憂",
          "鬱"
        ],
        "result": "憂鬱"
      }
    ],
    "droppable": [
      "一",
      "日",
      "冖",
      "心",
      "凵",
      "𠂭",
      "夂",
      "匕",
      "木",
      "缶",
      "彡"
    ],
    "radii": {
      "一": 22,
      "日": 22,
      "冖": 22,
      "心": 22,
      "凵": 22,
      "𠂭": 22,
      "夂": 22,
      "匕": 22,
      "木": 22,
      "缶": 22,
      "彡": 22,
      "百": 30,
      "@yu_top": 38,
      "㥑": 46,
      "𠚍": 30,
      "憂": 48,
      "鬯": 38,
      "@top_pair": 30,
      "@top": 38,
      "@top_cover": 46,
      "@bottom": 46,
      "鬱": 48,
      "憂鬱": 58
    },
    "fragments": {
      "@top_pair": {
        "operator": "⿰",
        "components": [
          "木",
          "缶"
        ]
      },
      "@top": {
        "operator": "⿲",
        "components": [
          "木",
          "缶",
          "木"
        ]
      },
      "@top_cover": {
        "operator": "⿱",
        "components": [
          "@top",
          "冖"
        ]
      },
      "@bottom": {
        "operator": "⿰",
        "components": [
          "鬯",
          "彡"
        ]
      },
      "@yu_top": {
        "operator": "⿱",
        "components": [
          "百",
          "冖"
        ]
      }
    }
  },
  {
    "word": "森林",
    "reading": "しんりん",
    "meaning": "Forest",
    "recipes": [
      {
        "components": [
          "木",
          "木"
        ],
        "result": "林"
      },
      {
        "components": [
          "木",
          "林"
        ],
        "result": "森"
      },
      {
        "components": [
          "森",
          "林"
        ],
        "result": "森林"
      }
    ],
    "droppable": [
      "木"
    ],
    "radii": {
      "木": 22,
      "林": 31,
      "森": 40,
      "森林": 52
    }
  },
  {
    "word": "明日",
    "reading": "あした",
    "meaning": "Tomorrow",
    "recipes": [
      {
        "components": [
          "日",
          "月"
        ],
        "result": "明"
      },
      {
        "components": [
          "明",
          "日"
        ],
        "result": "明日"
      }
    ],
    "droppable": [
      "日",
      "月"
    ],
    "radii": {
      "日": 22,
      "月": 22,
      "明": 31,
      "明日": 52
    }
  },
  {
    "word": "休日",
    "reading": "きゅうじつ",
    "meaning": "Day off",
    "recipes": [
      {
        "components": [
          "亻",
          "木"
        ],
        "result": "休"
      },
      {
        "components": [
          "休",
          "日"
        ],
        "result": "休日"
      }
    ],
    "droppable": [
      "亻",
      "木",
      "日"
    ],
    "radii": {
      "亻": 22,
      "木": 22,
      "日": 22,
      "休": 31,
      "休日": 52
    }
  },
  {
    "word": "男女",
    "reading": "だんじょ",
    "meaning": "Men and women",
    "recipes": [
      {
        "components": [
          "田",
          "力"
        ],
        "result": "男"
      },
      {
        "components": [
          "男",
          "女"
        ],
        "result": "男女"
      }
    ],
    "droppable": [
      "田",
      "力",
      "女"
    ],
    "radii": {
      "田": 22,
      "力": 22,
      "女": 22,
      "男": 31,
      "男女": 52
    }
  },
  {
    "word": "休校",
    "reading": "きゅうこう",
    "meaning": "School closure",
    "recipes": [
      {
        "components": [
          "亻",
          "木"
        ],
        "result": "休"
      },
      {
        "components": [
          "木",
          "交"
        ],
        "result": "校"
      },
      {
        "components": [
          "休",
          "校"
        ],
        "result": "休校"
      }
    ],
    "droppable": [
      "亻",
      "木",
      "交"
    ],
    "radii": {
      "亻": 22,
      "木": 22,
      "交": 22,
      "休": 31,
      "校": 31,
      "休校": 52
    }
  },
  {
    "word": "明暗",
    "reading": "めいあん",
    "meaning": "Light and darkness",
    "recipes": [
      {
        "components": [
          "日",
          "月"
        ],
        "result": "明"
      },
      {
        "components": [
          "日",
          "音"
        ],
        "result": "暗"
      },
      {
        "components": [
          "明",
          "暗"
        ],
        "result": "明暗"
      }
    ],
    "droppable": [
      "日",
      "月",
      "音"
    ],
    "radii": {
      "日": 22,
      "月": 22,
      "音": 22,
      "明": 31,
      "暗": 31,
      "明暗": 52
    }
  },
  {
    "word": "好物",
    "reading": "こうぶつ",
    "meaning": "Favorite food",
    "recipes": [
      {
        "components": [
          "女",
          "子"
        ],
        "result": "好"
      },
      {
        "components": [
          "牛",
          "勿"
        ],
        "result": "物"
      },
      {
        "components": [
          "好",
          "物"
        ],
        "result": "好物"
      }
    ],
    "droppable": [
      "女",
      "子",
      "牛",
      "勿"
    ],
    "radii": {
      "女": 22,
      "子": 22,
      "牛": 22,
      "勿": 22,
      "好": 31,
      "物": 31,
      "好物": 52
    }
  }
]
