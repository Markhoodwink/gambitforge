import { buildBlackRepertoire, type BlackBranchSpec } from './blackRepertoireBuilder';
import type {
  MiddlegamePlan,
  OpeningDeck,
  OpeningDefenseGroup,
  PlanQuiz,
} from '../types/opening';

interface RawPlanSpec extends Omit<MiddlegamePlan, 'planQuiz'> {
  planQuizzes: [PlanQuiz, PlanQuiz, PlanQuiz];
}

function makePlan(spec: RawPlanSpec): MiddlegamePlan {
  return {
    ...spec,
    planQuiz: spec.planQuizzes[0],
  };
}

export const SICILIAN_NAJDORF_DEFENSE_GROUPS: OpeningDefenseGroup[] = [
  { id: 'english', label: '6. Be3 Английская', moveHint: '6. Be3' },
  { id: 'classic', label: '6. Be2 / 6. Bc4', moveHint: '6. Be2 / Bc4' },
  { id: 'bg5', label: '6. Bg5 Главная', moveHint: '6. Bg5' },
  { id: 'anti-d6', label: '3. Bb5+ / 3. c3', moveHint: '3. Bb5+ / c3' },
];

const BRANCH_SPECS: BlackBranchSpec[] = [
  {
    id: 'sicilian-najdorf-english',
    name: 'Английская атака (6. Be3 e5)',
    shortName: 'Английская (6. Be3 e5)',
    eco: 'B90',
    defenseGroup: 'english',
    tier: 1,
    poolShare: 32,
    description:
      'Захватываем центр ходом 6... e5, отгоняя коня d4, развиваем фигуры по классической схеме и готовим контригру на ферзевом фланге.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6',
      'Be3', 'e5', 'Nb3', 'Be6', 'f3', 'Be7', 'Qd2', 'O-O', 'O-O-O', 'Nbd7',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Фундамент Найдорфа (2... d6)',
        explanation:
          'Берём под контроль поле e5 и открываем белопольного слона, готовя переход к системе 5... a6.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Открытая Сицилианская (3... cxd4)',
        explanation:
          'Размен фланговой пешки c на центральную пешку d даёт чёрным полуоткрытую линию c и перевес в центре.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Атака пешки e4 (4... Nf6)',
        explanation:
          'Развиваем коня с нападением на e4, вынуждая белых защититься ходом 5. Nc3.',
        arrows: [
          { orig: 'g8', dest: 'f6', brush: 'green' },
          { orig: 'f6', dest: 'e4', brush: 'yellow' },
        ],
      },
      9: {
        conceptTitle: 'Ход Найдорфа! (5... a6)',
        explanation:
          'Профилактика поля b5 против Bb5+/Ndb5 и подготовка ...e5 или ...b5. Самое гибкое построение в сицилианской.',
        whyNotAlternative:
          'Не спешите с 5... e5 до 5... a6 — иначе следует неприятный шах 6. Bb5+.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
        highlights: [{ square: 'b5', brush: 'yellow' }],
        commonMistakes: [
          {
            moveSan: 'e5',
            refutationSan: 'Bb5+',
            reason:
              'Не спешите с ...e5 до хода a6! Шах 6. Bb5+ нарушает координацию чёрных фигур. Сначала всегда 5... a6!',
          },
        ],
      },
      11: {
        conceptTitle: 'Захват пространства (6... e5)',
        explanation:
          'Главная идея Найдорфа против 6. Be3: прогоняем коня d4 на пассивное поле b3 и контролируем центр.',
        whyNotAlternative:
          '6... e6 возможно (переход в Схевенинген), но 6... e5 активнее борется за центр.',
        arrows: [
          { orig: 'e7', dest: 'e5', brush: 'green' },
          { orig: 'e5', dest: 'd4', brush: 'red' },
        ],
        bookAlternatives: [
          {
            san: 'e6',
            note: '6... e6 — крепкий Схевенингенский строй. 6... e5 — главная идея Найдорфа: захватываем центр и прогоняем коня d4.',
          },
        ],
      },
      13: {
        conceptTitle: 'Контроль d5 (7... Be6)',
        explanation:
          'Развиваем слона и защищаем ключевое слабое поле d5.',
        arrows: [
          { orig: 'c8', dest: 'e6', brush: 'green' },
          { orig: 'e6', dest: 'd5', brush: 'yellow' },
        ],
      },
      15: {
        conceptTitle: 'Слон на e7 (8... Be7)',
        explanation:
          'Готовим короткую рокировку и прикрываем поле g5.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Безопасность короля (9... O-O)',
        explanation:
          'Рокируем и соединяем ладьи, готовя контригру на ферзевом фланге.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Поддержка ферзевого фланга (10... Nbd7)',
        explanation:
          'Конь переходит на b6 или c5 для давления на b3/c4, не перекрывая слона e6.',
        arrows: [
          { orig: 'b8', dest: 'd7', brush: 'green' },
          { orig: 'd7', dest: 'b6', brush: 'blue' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Встречные атаки в Английской атаке',
      explanation:
        'Классическая гонка разносторонних рокировок: чёрные толкают ...b5, ...Rc8 и ...Nb6–c4, пока белые готовят g4–h4.',
      arrows: [
        { orig: 'b7', dest: 'b5', brush: 'green' },
        { orig: 'a8', dest: 'c8', brush: 'blue' },
      ],
    },
  },
  {
    id: 'sicilian-najdorf-classic',
    name: 'Классическая система (6. Be2 e5)',
    shortName: 'Классическая (6. Be2 e5)',
    eco: 'B92',
    defenseGroup: 'classic',
    tier: 1,
    poolShare: 20,
    description:
      'Отвечаем на спокойное 6. Be2 активным 6... e5, уравнивая пространство и готовя ...d5.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6',
      'Be2', 'e5', 'Nb3', 'Be7', 'O-O', 'O-O', 'Be3', 'Be6', 'Qd2', 'Nbd7',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Уравнение пространства (6... e5)',
        explanation:
          'Раз слон уже пошёл на e2, у белых нет агрессивной атаки; смело захватываем центр ходом 6... e5.',
        arrows: [{ orig: 'e7', dest: 'e5', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'e6',
            note: '6... e6 — солидный ход, но 6... e5 сразу решает проблему пространства и активизирует фигуры.',
          },
        ],
      },
      13: {
        conceptTitle: 'Гармоничное развитие (7... Be7)',
        explanation:
          'Контролируем g5 и готовим рокировку.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Короткая рокировка (8... O-O)',
        explanation:
          'Король в безопасности, ладья готова к выходу на c8.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Контроль поля d5 (9... Be6)',
        explanation:
          'Укрепляем центральный пункт d5 и прицеливаемся к коню b3.',
        arrows: [{ orig: 'c8', dest: 'e6', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Завершение развития (10... Nbd7)',
        explanation:
          'Готовим ...b5, ...Rc8 и в подходящий момент освобождающий прорыв ...d5.',
        arrows: [{ orig: 'b8', dest: 'd7', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Прочная позиция с прорывом ...d5',
      explanation:
        'Чёрные легко развились и готовы к активной игре на ферзевом фланге (...b5, ...Rc8) или в центре (...d5).',
      arrows: [{ orig: 'd6', dest: 'd5', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-najdorf-moscow',
    name: 'Московский вариант (3. Bb5+ Bd7)',
    shortName: 'Московский (3. Bb5+ Bd7)',
    eco: 'B52',
    defenseGroup: 'anti-d6',
    tier: 1,
    poolShare: 18,
    description:
      'Меняем белопольных слонов, расставляемся по схеме с ...Nc6, ...e6 и наносим уравнивающий удар ...d5!',
    rootReplySan: 'Bb5+',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'Bb5+', 'Bd7', 'Bxd7+', 'Qxd7', 'O-O', 'Nc6',
      'c3', 'Nf6', 'Re1', 'e6', 'd4', 'cxd4', 'cxd4', 'd5', 'e5', 'Ne4',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Размен слонов (3... Bd7)',
        explanation:
          'В сицилианской выгодно разменять белопольного слона, не портя пешечную структуру.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'Nd7',
            note: '3... Nd7 — популярная альтернатива, сохраняющая слонов. Размен 3... Bd7 проще: чёрные быстро уравнивают подрывом ...d5.',
          },
        ],
      },
      7: {
        conceptTitle: 'Освобождаем c6 для коня (4... Qxd7)',
        explanation:
          'Бьём ферзём, чтобы конь b8 занял своё лучшее центральное поле c6.',
        arrows: [{ orig: 'd8', dest: 'd7', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'Nxd7',
            note: '4... Nxd7 возможно, но 4... Qxd7 сохраняет поле c6 для второго коня.',
          },
        ],
      },
      9: {
        conceptTitle: 'Контроль d4 и e5 (5... Nc6)',
        explanation:
          'Развиваем коня в центр, не давая белым легко построить пешечную пару d4+e4.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Нападение на e4 (6... Nf6)',
        explanation:
          'Заставляем белых защищать e4 и готовим ...e6 и ...d5.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Готовим ...d5 (7... e6)',
        explanation:
          'Открываем слона f8 и подкрепляем центральный прорыв ...d5.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Размен на d4 (8... cxd4)',
        explanation:
          'Очищаем линию c и готовим удар по центру.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Уравнивающий прорыв! (9... d5)',
        explanation:
          'Мощнейший удар: либо белые меняются, либо толкают e5, уступая коню форпост e4.',
        arrows: [{ orig: 'd6', dest: 'd5', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Форпост в центре (10... Ne4)',
        explanation:
          'Конь занимает идеальное поле e4, откуда его трудно выбить.',
        arrows: [{ orig: 'f6', dest: 'e4', brush: 'green' }],
        highlights: [{ square: 'e4', brush: 'yellow' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Полное уравнение и форпост на e4',
      explanation:
        'Чёрные спокойно завершают развитие (...Be7, ...O-O, ...f6) и чувствуют себя в эндшпиле не хуже белых.',
      arrows: [{ orig: 'f8', dest: 'e7', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-najdorf-sozin',
    name: 'Атака Созина–Фишера (6. Bc4 e6)',
    shortName: 'Созин–Фишер (6. Bc4 e6)',
    eco: 'B88',
    defenseGroup: 'classic',
    tier: 2,
    poolShare: 12,
    description:
      'Тупим слона c4 ходом ...e6, отбрасываем его пешкой ...b5 и защищаемся от ловушки 10. e5 ходом 9... Qc7.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6',
      'Bc4', 'e6', 'Bb3', 'b5', 'O-O', 'Be7', 'Qf3', 'Qc7', 'Qg3', 'O-O',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Закрываем диагональ Созина (6... e6)',
        explanation:
          'Против 6. Bc4 играть ...e5 нельзя из-за ослабления f7/d5; ставим прочный заслон 6... e6.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Захват ферзевого фланга (7... b5)',
        explanation:
          'Развиваем контригру, создавая угрозу ...b4 с выигрышем пешки e4.',
        arrows: [
          { orig: 'b7', dest: 'b5', brush: 'green' },
          { orig: 'b5', dest: 'b4', brush: 'blue' },
        ],
      },
      15: {
        conceptTitle: 'Развитие слона (8... Be7)',
        explanation:
          'Готовим рокировку, но помним о тактике после 9. Qf3!',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Защита от ловушки e5! (9... Qc7)',
        explanation:
          'Убираем ладью из-под рентгена ферзя f3 по длинной диагонали и контролируем e5!',
        arrows: [{ orig: 'd8', dest: 'c7', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'O-O',
            refutationSan: 'e5',
            reason:
              'Классическая ловушка! После 9... O-O? удар 10. e5 одновременно нападает на коня f6 и вскрывает атаку ферзя на ладью a8. Сначала 9... Qc7!',
          },
        ],
      },
      19: {
        conceptTitle: 'Безопасная рокировка (10... O-O)',
        explanation:
          'Теперь прорыва e5 нет, и король спокойно уходит на g8.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Инициатива на ферзевом фланге',
      explanation:
        'Чёрные защитили все тактические пункты и готовы вывести слона на b7 и разменять опасного коня d4.',
      arrows: [{ orig: 'c8', dest: 'b7', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-najdorf-bg5',
    name: 'Главная линия (6. Bg5 e6)',
    shortName: 'Главная (6. Bg5 e6)',
    eco: 'B96',
    defenseGroup: 'bg5',
    tier: 2,
    poolShare: 12,
    description:
      'Встречаем острый выпад 6. Bg5 надёжным 6... e6, избегаем связки f6 и готовим контригру на ферзевом фланге.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6',
      'Bg5', 'e6', 'f4', 'Be7', 'Qf3', 'Qc7', 'O-O-O', 'Nbd7', 'g4', 'b5',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Нейтрализация связки (6... e6)',
        explanation:
          'Против 6. Bg5 надёжнее всего укрепить центр ходом 6... e6, не ослабляя поле d5.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'e5',
            refutationSan: 'Bxf6',
            reason:
              'После 6... e5? белые бьют 7. Bxf6 и намертво захватывают слабое поле d5. Против 6. Bg5 надёжнее 6... e6!',
          },
        ],
      },
      13: {
        conceptTitle: 'Снятие связки (7... Be7)',
        explanation:
          'Освобождаем коня f6 и ферзя d8 от связки слоном g5.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Активация ферзя (8... Qc7)',
        explanation:
          'Ферзь встаёт на идеальное сицилианское поле c7, контролируя e5 и линию c.',
        arrows: [{ orig: 'd8', dest: 'c7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Развитие коня (9... Nbd7)',
        explanation:
          'Защищаем поле f6 и готовим ...b5 и ...Bb7.',
        arrows: [{ orig: 'b8', dest: 'd7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Встречный штурм! (10... b5)',
        explanation:
          'Начинаем пешечную атаку на короля белых в центре и на ферзевом фланге.',
        arrows: [
          { orig: 'b7', dest: 'b5', brush: 'green' },
          { orig: 'b5', dest: 'b4', brush: 'red' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Динамическое равновесие',
      explanation:
        'Острейшая позиция Найдорфа: чёрные продолжают ...Bb7, ...b4 и ...Nc5, атакуя длинную рокировку белых.',
      arrows: [{ orig: 'c8', dest: 'b7', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-najdorf-alapin',
    name: 'Отложенный Алапин (3. c3 Nf6)',
    shortName: 'Отложенный Алапин (3. c3)',
    eco: 'B50',
    defenseGroup: 'anti-d6',
    tier: 3,
    poolShare: 6,
    description:
      'Давим на e4, избегаем ловушки 4... Nxe4? и легко уравниваем ударом ...d5 в центре.',
    rootReplySan: 'c3',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'c3', 'Nf6', 'Be2', 'Nc6', 'd4', 'cxd4',
      'cxd4', 'd5', 'exd5', 'Nxd5', 'O-O', 'e6', 'Nc3', 'Be7', 'Re1', 'O-O',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Контратака пешки e4 (3... Nf6)',
        explanation:
          'Не даём белым спокойно построить центр d4+e4 без контригры.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Хладнокровное развитие (4... Nc6)',
        explanation:
          'Забираем под контроль центр; бить на e4 нельзя из-за двойного удара 5. Qa4+!',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Nxe4',
            refutationSan: 'Qa4+',
            reason:
              'Классический зевок! После 4... Nxe4? двойной удар 5. Qa4+ выигрывает коня e4. Развивайте коня 4... Nc6!',
          },
        ],
      },
      9: {
        conceptTitle: 'Размен центра (5... cxd4)',
        explanation:
          'Меняемся на d4, чтобы сразу ударить по центру ходом ...d5.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Уравнивающий прорыв (6... d5)',
        explanation:
          'Сразу вскрываем центр, оставляя белых с изолированной пешкой d4.',
        arrows: [{ orig: 'd6', dest: 'd5', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Блокада изолятора (7... Nxd5)',
        explanation:
          'Конь занимает идеальное блокадное поле d5.',
        arrows: [{ orig: 'f6', dest: 'd5', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Укрепляем центр (8... e6)',
        explanation:
          'Открываем слона f8 и закрепляем коня d5.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Развитие слона (9... Be7)',
        explanation:
          'Готовим короткую рокировку.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Завершение развития (10... O-O)',
        explanation:
          'Полное уравнение — у белых слабая пешка d4, на которую удобно давить.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Идеальная блокада против изолятора d4',
      explanation:
        'Чёрные спокойно выводят слона на f6 или d7, ставят ладью на c8 и давят на изолированную пешку d4.',
      arrows: [{ orig: 'e7', dest: 'f6', brush: 'blue' }],
    },
  },
];

const built = buildBlackRepertoire({
  openingId: 'sicilian-najdorf',
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  rootTitle: 'Сицилианская: Вариант Найдорфа',
  rootExplanation:
    'После 1. e4 c5 2. Nf3 играем 2... d6, переходя в главную линию Найдорфа (5... a6) или встречая боковые схемы 3. Bb5+ и 3. c3.',
  branches: BRANCH_SPECS,
});

export const SICILIAN_NAJDORF_ROOT_FEN = built.rootFen;
export const SICILIAN_NAJDORF_ROOT_ID = built.rootId;
export const SICILIAN_NAJDORF_BRANCHES = built.branches;
export const SICILIAN_NAJDORF_NODES = built.graph;
export const SICILIAN_NAJDORF_COLD_START_MAP = built.coldStartMap;
export const SICILIAN_NAJDORF_ALL_DECISION_IDS = built.allDecisionIds;
export const SICILIAN_NAJDORF_BRANCH_DECISION_IDS = built.branchDecisionIds;

export const SICILIAN_NAJDORF_PLANS: Record<string, MiddlegamePlan> = {
  'sicilian-najdorf-english': makePlan({
    branchId: 'sicilian-najdorf-english',
    structureName: 'Структура Болеславского (пешка d6, дыра d5)',
    keyBreak: '...b5–b4, ...Rc8 и ...d5',
    whitePlan: [
      'Белые ведут пешечный штурм на королевском фланге (g4–h4–g5, Bh6).',
    ],
    blackCounterplay:
      'Контратакуем на ферзевом фланге: ...b5, ...Rc8, ...Nb6–c4 и подрыв ...d5 в нужный момент.',
    planArrows: [
      { orig: 'b7', dest: 'b5', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Куда перебрасывается конь d7 в Английской атаке, чтобы создать давление на ферзевый фланг?',
        options: [
          {
            label: 'На f8 для глухой защиты',
            explanation: 'Пассивная защита на королевском фланге отдаёт белым инициативу.',
          },
          {
            label: 'На b6 и далее на c4 (при поддержке ладьи c8 и ...b5)',
            explanation: 'Верно! С поля c4 конь атакует пешку b2 и слона e3.',
          },
          {
            label: 'На h5',
            explanation: 'На h5 конь не участвует в контригре на ферзевом фланге.',
          },
        ],
        correctIndex: 1,
      },
      {
        question: 'Какой центральный прорыв полностью решает все проблемы чёрных со слабостью поля d5?',
        options: [
          {
            label: 'Освобождающий удар ...d6–d5',
            explanation: 'Точно! После ...d5 отсталая пешка исчезает, а фигуры чёрных активизируются.',
          },
          {
            label: 'Ход ...f7–f5',
            explanation: 'Ход ...f5 вскрывает короля под атаку белых фигур.',
          },
          {
            label: 'Ход ...e5–e4',
            explanation: 'Отдаёт поле d4 без компенсации.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'На каком фланге чёрные создают контригру при разносторонних рокировках?',
        options: [
          {
            label: 'На ферзевом фланге (...b5–b4, линия c)',
            explanation: 'Верно! Именно там расположен белый король после 10. O-O-O.',
          },
          {
            label: 'На королевском фланге (...g5–g4)',
            explanation: 'Там стоит собственный король чёрных.',
          },
          {
            label: 'Чёрные стремятся только к немедленному размену ладей',
            explanation: 'Позиция требует острой встречной атаки.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-najdorf-classic': makePlan({
    branchId: 'sicilian-najdorf-classic',
    structureName: 'Классический Найдорф с односторонними рокировками',
    keyBreak: '...d5 или ...b5 и давление по линии c',
    whitePlan: [
      'Белые пытаются зажать ферзевый фланг (a4, f4) и контролировать поле d5.',
    ],
    blackCounterplay:
      'Проводим ...b5, ставим ладью на c8 и готовим центральный прорыв ...d5 или атаку на пешку e4.',
    planArrows: [
      { orig: 'b7', dest: 'b5', brush: 'green' },
      { orig: 'd6', dest: 'd5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd5', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Какой главный прорыв готовит чёрным полную свободу фигур в Классической системе?',
        options: [
          {
            label: 'Прорыв ...d6–d5',
            explanation: 'Верно! После ...d5 у чёрных не остаётся ни одной слабости.',
          },
          {
            label: 'Ход ...h7–h5',
            explanation: 'При односторонних рокировках это лишь ослабляет короля.',
          },
          {
            label: 'Размен слона e6 на коня b3',
            explanation: 'Слон e6 контролирует центр; менять его без нужды не стоит.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда чёрные обычно ставят ладью с a8 в этой структуре?',
        options: [
          {
            label: 'На полуоткрытую линию c (Rc8)',
            explanation: 'Точно! Ладья на c8 поддерживает ...c4 или ...Nc5 и давит на c2.',
          },
          {
            label: 'На b8',
            explanation: 'Без 6. Be2–a4 в этом нет необходимости — важнее линия c.',
          },
          {
            label: 'На e8',
            explanation: 'На e8 обычно идёт ладья с f8 после ...Re8.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Как чёрные реагируют на ход белых f2–f4?',
        options: [
          {
            label: 'Бьют ...exf4 и захватывают поле e5 для фигур',
            explanation: 'Верно! Поле e5 становится отличным форпостом для коня или слона.',
          },
          {
            label: 'Играют ...g7–g5',
            explanation: 'Слишком рискованно перед собственным королём.',
          },
          {
            label: 'Отступают конём f6 на g8',
            explanation: 'Конь f6 занимает активную позицию и отступать не должен.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-najdorf-moscow': makePlan({
    branchId: 'sicilian-najdorf-moscow',
    structureName: 'Французско-сицилианский центр с форпостом e4',
    keyBreak: '...f6 / ...Qb5 и давление по линии c',
    whitePlan: [
      'Белые пытаются согнать коня e4 (Nc3, Bf4, Nd2) и атаковать по линии e.',
    ],
    blackCounterplay:
      'Удерживаем центр с помощью ...Be7, ...O-O, ...f6 и переводим ферзя на b5/c4 для давления на ферзевый фланг.',
    planArrows: [
      { orig: 'f8', dest: 'e7', brush: 'green' },
      { orig: 'f7', dest: 'f6', brush: 'blue' },
    ],
    planHighlights: [{ square: 'e4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Какую роль играет конь на e4 в Московском варианте?',
        options: [
          {
            label: 'Блокирует центр и мешает белым развить фигуры ферзевого фланга',
            explanation: 'Верно! Конь на e4 — главный козырь позиции чёрных.',
          },
          {
            label: 'Готовит немедленную жертву на f2',
            explanation: 'Без поддержки других фигур жертва на f2 некорректна.',
          },
          {
            label: 'Защищает пешку d5 от взятия ферзём',
            explanation: 'Пешка d5 защищена пешкой e6.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Каким пешечным ходом чёрные подрывают передовую пешку e5 после рокировки?',
        options: [
          {
            label: 'Подрывом ...f7–f6',
            explanation: 'Точно! После ...f6 центр белых рушится, а ладья f8 открывается.',
          },
          {
            label: 'Ходом ...g7–g5',
            explanation: 'Ослабляет короля без давления на e5.',
          },
          {
            label: 'Ходом ...a7–a5',
            explanation: 'Не затрагивает пешечную цепь в центре.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему чёрным выгоден размен белопольных слонов на 3-м ходу?',
        options: [
          {
            label: 'У белых исчезает защитник слабых белых полей и ослабляется контроль над d5',
            explanation: 'Верно! Чёрные затем легко ставят пешки на e6 и d5, не запирая своего «плохого» слона.',
          },
          {
            label: 'Чёрные сразу получают лишнюю пешку',
            explanation: 'Материал остаётся равным.',
          },
          {
            label: 'Белые лишаются права на рокировку',
            explanation: 'Белые успешно делают короткую рокировку.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-najdorf-sozin': makePlan({
    branchId: 'sicilian-najdorf-sozin',
    structureName: 'Атака Созина с длинной диагональю b7–g2',
    keyBreak: '...Bb7, ...b4 и ...d5',
    whitePlan: [
      'Белые атакуют королевский фланг (f4–f5, Bh6, Qh4).',
    ],
    blackCounterplay:
      'Выводим слона на b7 (давление на e4!), толкаем ...b4, прогоняя коня c3, и готовим контрудар ...d5.',
    planArrows: [
      { orig: 'c8', dest: 'b7', brush: 'green' },
      { orig: 'b5', dest: 'b4', brush: 'blue' },
    ],
    planHighlights: [{ square: 'e4', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какую тактическую ловушку предотвращает ход 9... Qc7 перед рокировкой?',
        options: [
          {
            label: 'Прорыв 10. e5 с двойным нападением на коня f6 и ладью a8',
            explanation: 'Верно! Ферзь с c7 убирает рентген с диагонали и держит пункт e5.',
          },
          {
            label: 'Мат на h7 ходом Qf7',
            explanation: 'Пункт f7 защищён слоном e7.',
          },
          {
            label: 'Вилку Nd5',
            explanation: 'Поле d5 контролируется пешкой e6.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда развивается белопольный слон чёрных после рокировки в Атаке Созина?',
        options: [
          {
            label: 'На b7, нацеливаясь на пешку e4 и короля белых',
            explanation: 'Точно! Слон b7 в сочетании с ...b4 создаёт мощное давление на центр.',
          },
          {
            label: 'На d7',
            explanation: 'На d7 слон стоит слишком пассивно.',
          },
          {
            label: 'На g4 для связки коня f3',
            explanation: 'В варианте Созина на g4 часто попадает под h3 — гораздо активнее диагональ a8–h1.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какое важное правило действует против слона b3?',
        options: [
          {
            label: 'Выменить его конём (...Na5xb3) при первой возможности',
            explanation: 'Верно! Слон b3 — главная атакующая фигура белых на короля.',
          },
          {
            label: 'Закрыть диагональ ходом ...d5–d4',
            explanation: 'Если центр закроется, слон b3 упрётся в e6, но обычно лучше просто разменять его конём на a5.',
          },
          {
            label: 'Пожертвовать качество на c3',
            explanation: 'Жертва на c3 без причины не нужна.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-najdorf-bg5': makePlan({
    branchId: 'sicilian-najdorf-bg5',
    structureName: 'Острый Найдорф с 6. Bg5',
    keyBreak: '...b4, ...Bb7 и ...Nc5',
    whitePlan: [
      'Белые наступают пешками g4–g5 и f4–f5, стремясь вскрыть королевский фланг.',
    ],
    blackCounterplay:
      'Быстро выводим слона на b7, толкаем ...b4, переводим коня на c5/e5 и держим короля в центре или уводим на e7/O-O-O.',
    planArrows: [
      { orig: 'c8', dest: 'b7', brush: 'green' },
      { orig: 'b5', dest: 'b4', brush: 'red' },
    ],
    planHighlights: [{ square: 'e4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Почему против 6. Bg5 нельзя играть 6... e5?',
        options: [
          {
            label: 'После 7. Bxf6 белые получают вечный форпост на ослабленном поле d5',
            explanation: 'Верно! Чёрные теряют контроль над d5 и портят структуру.',
          },
          {
            label: 'Белые сразу выигрывают пешку e5',
            explanation: 'Пешка e5 защищена, но позиция рассыпается позиционно.',
          },
          {
            label: 'Белые форсированно забирают пешку b7 ходом Qxb7',
            explanation: 'Пешка b7 не провисает сразу, но стратегически позиция после 7. Bxf6 и Nd5 рассыпается.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую цель преследует фланговый бросок 10... b5 против длинной рокировки белых?',
        options: [
          {
            label: 'Оттеснить коня c3 от защиты e4 и вскрыть линии на ферзевом фланге',
            explanation: 'Точно! Это главная контратака Найдорфа.',
          },
          {
            label: 'Запереть ферзевый фланг намертво',
            explanation: 'Чёрные стремятся именно вскрыть линии против короля c1.',
          },
          {
            label: 'Разменять ферзей на c7',
            explanation: 'Ферзь c7 участвует в атаке.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда часто переводится конь с d7 при появлении слона на b7?',
        options: [
          {
            label: 'На c5 (или b6) с атакой на пешку e4 и коня b3',
            explanation: 'Верно! Конь на c5 усиливает давление на e4 и d3.',
          },
          {
            label: 'На f8',
            explanation: 'При открытой игре с длинной рокировкой белых нужна активная контригра.',
          },
          {
            label: 'На b8 обратно',
            explanation: 'Отступление назад теряет драгоценные темпы.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-najdorf-alapin': makePlan({
    branchId: 'sicilian-najdorf-alapin',
    structureName: 'Блокада изолированной пешки d4',
    keyBreak: '...Bf6, ...Rc8 и давление на d4',
    whitePlan: [
      'Белые пытаются развить инициативу в центре и на королевском фланге (Bg5, Qd2, Rad1).',
    ],
    blackCounterplay:
      'Держим блокаду на d5, ставим слона на f6 и ладью на c8, вымениваем фигуры и выигрываем слабую пешку d4 в эндшпиле.',
    planArrows: [
      { orig: 'e7', dest: 'f6', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd4', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Почему ход 4... Nxe4? является грубой ошибкой против Отложенного Алапина?',
        options: [
          {
            label: 'После 5. Qa4+ двойной удар на короля и коня выигрывает фигуру',
            explanation: 'Верно! Белые забирают коня e4 на следующем ходу.',
          },
          {
            label: 'Чёрные теряют право на рокировку после Bb5+',
            explanation: 'Главная беда — немедленная потеря коня e4 после двойного удара 5. Qa4+.',
          },
          {
            label: 'Белые захватывают центр ходом d4–d5 с темпом',
            explanation: 'Точное опровержение — именно шах 5. Qa4+ с выигрышем фигуры на e4.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'На какое поле выгодно перевести чернопольного слона с e7 после рокировки?',
        options: [
          {
            label: 'На f6, усиливая давление на изолированную пешку d4',
            explanation: 'Точно! Слон f6, конь c6 и ферзь давят на d4.',
          },
          {
            label: 'На d6',
            explanation: 'На d6 слон мешает ладьям и попадает под Ne4.',
          },
          {
            label: 'На g5',
            explanation: 'Поле g5 контролируется белыми и не давит на d4.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую слабость белых чёрные атакуют на протяжении всего миттельшпиля?',
        options: [
          {
            label: 'Изолированную ферзевую пешку d4',
            explanation: 'Верно! Она отрезана от пешек и требует постоянной защиты фигурами.',
          },
          {
            label: 'Пешку h2',
            explanation: 'Королевский фланг белых надёжно защищён.',
          },
          {
            label: 'Пешку b2',
            explanation: 'Главный объект атаки — центр (d4).',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
};

export const SICILIAN_NAJDORF_DECK: OpeningDeck = {
  id: 'sicilian-najdorf',
  familyId: 'sicilian-defense',
  title: 'Сицилианская: Найдорф',
  shortTitle: 'Найдорф (5... a6)',
  subtitle: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6',
  playerColor: 'black',
  ecoRange: 'B50–B99',
  description:
    'Классический вариант Найдорфа за чёрных: Английская атака (6. Be3), Классическая (6. Be2), Созин (6. Bc4), Главная (6. Bg5), Московский вариант (3. Bb5+) и Отложенный Алапин (3. c3).',
  rootId: SICILIAN_NAJDORF_ROOT_ID,
  rootFen: SICILIAN_NAJDORF_ROOT_FEN,
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  defenseGroups: SICILIAN_NAJDORF_DEFENSE_GROUPS,
  branches: SICILIAN_NAJDORF_BRANCHES,
  graph: SICILIAN_NAJDORF_NODES,
  coldStartMap: SICILIAN_NAJDORF_COLD_START_MAP,
  allDecisionIds: SICILIAN_NAJDORF_ALL_DECISION_IDS,
  branchDecisionIds: SICILIAN_NAJDORF_BRANCH_DECISION_IDS,
  middlegamePlans: SICILIAN_NAJDORF_PLANS,
};
