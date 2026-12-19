// Fixed spoken lines in each language. A Hausa, Yoruba and Igbo speaker should check
// these before launch. They are cached as audio in Redis, so they cost nothing after the first use.
import type { LanguageCode } from "./speech.js";

type Line = "greeting" | "hold" | "transfer" | "owner_busy" | "not_heard" | "error" | "welcome_back";

const lines: Record<Line, Record<LanguageCode, string>> = {
  greeting: {
    en: "Hello, thank you for calling. How can I help you?",
    ha: "Sannu, mun gode da kiran ka. Me zan taimaka maka da shi?",
    yo: "Ẹ n lẹ́, ẹ ṣé fún ìpè yín. Kí ni mo lè ṣe fún yín?",
    ig: "Ndewo, daalụ maka ịkpọ oku. Kedu ka m ga-esi nyere gị aka?",
    pcm: "Hello, thank you for calling. Wetin I fit do for you?",
  },
  hold: {
    en: "One moment, please.",
    ha: "Don Allah ka jira kadan.",
    yo: "Ẹ jọ̀ọ́, ẹ dúró díẹ̀.",
    ig: "Biko, chere ntakịrị.",
    pcm: "Abeg hold on small.",
  },
  transfer: {
    en: "Please hold, I am connecting you to my colleague.",
    ha: "Don Allah ka jira, ina hada ka da abokin aikina.",
    yo: "Ẹ jọ̀ọ́ ẹ dúró, mo ń so yín pọ̀ mọ́ alábàáṣiṣẹ́ mi.",
    ig: "Biko chere, ana m ejikọ gị na onye ọrụ ibe m.",
    pcm: "Abeg hold, I dey connect you to my colleague.",
  },
  owner_busy: {
    en: "Sorry, my colleague is busy right now. Please tell me your message, and they will call you back.",
    ha: "Yi hakuri, abokin aikina yana da aiki yanzu. Don Allah fada min sakonka, zai kira ka daga baya.",
    yo: "Ẹ má bínú, alábàáṣiṣẹ́ mi kò ráàyè báyìí. Ẹ sọ ọ̀rọ̀ yín fún mi, wọn á pè yín padà.",
    ig: "Ndo, onye ọrụ ibe m nọ n'ọrụ ugbu a. Biko gwa m ozi gị, ọ ga-akpọghachi gị.",
    pcm: "Sorry, my colleague dey busy now. Abeg tell me your message, dem go call you back.",
  },
  not_heard: {
    en: "Sorry, I did not catch that. Please say it again.",
    ha: "Yi hakuri, ban ji ba. Don Allah sake fada.",
    yo: "Ẹ má bínú, mi ò gbọ́ yín dáadáa. Ẹ jọ̀ọ́ ẹ tún un sọ.",
    ig: "Ndo, anụghị m nke ọma. Biko kwuo ya ọzọ.",
    pcm: "Sorry, I no hear you well. Abeg talk am again.",
  },
  error: {
    en: "Sorry, something went wrong on our side. Please call again in a few minutes.",
    ha: "Yi hakuri, an samu matsala a bangarenmu. Don Allah ka sake kira nan da 'yan mintoci.",
    yo: "Ẹ má bínú, ìṣòro kan ṣẹlẹ̀ ní ọ̀dọ̀ wa. Ẹ jọ̀ọ́ ẹ pè padà lẹ́yìn ìṣẹ́jú díẹ̀.",
    ig: "Ndo, nsogbu dapụtara n'akụkụ anyị. Biko kpọọ ọzọ mgbe nkeji ole na ole gachara.",
    pcm: "Sorry, something spoil for our side. Abeg call again after some minutes.",
  },
  welcome_back: {
    en: "Welcome back. Let me connect you to my colleague again.",
    ha: "Barka da dawowa. Bari in sake hada ka da abokin aikina.",
    yo: "Ẹ káàbọ̀ padà. Ẹ jẹ́ kí n tún so yín pọ̀ mọ́ alábàáṣiṣẹ́ mi.",
    ig: "Nnọọ ọzọ. Ka m jikọọ gị na onye ọrụ ibe m ọzọ.",
    pcm: "Welcome back. Make I connect you to my colleague again.",
  },
};

export function line(name: Line, language: LanguageCode): string {
  return lines[name][language] ?? lines[name].en;
}
