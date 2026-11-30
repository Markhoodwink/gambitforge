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

export const SICILIAN_DRAGON_DEFENSE_GROUPS: OpeningDefenseGroup[] = [
  { id: 'yugoslav', label: 'Югославская 6. Be3', moveHint: '6. Be3' },
  { id: 'classic', label: '6. Be2 / 6. g3', moveHint: '6. Be2 / g3' },
  { id: 'levenfish', label: '6. f4 Левенфиш', moveHint: '6. f4' },
];

const BRANCH_SPECS: BlackBranchSpec[] = [
  {
    id: 'sicilian-dragon-yugoslav-bc4',
    name: 'Югославская атака (9. Bc4)',
    shortName: 'Югославская (9. Bc4)',
    eco: 'B78',
    defenseGroup: 'yugoslav',
    tier: 1,
    poolShare: 34,
    description:
      'Острейшая гонка разносторонних рокировок: слон на g7, быстрое ...O-O, ...Nc6, ...Bd7 и ...Rc8 с контратакой на c4 и c2.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6',
      'Be3', 'Bg7', 'f3', 'O-O', 'Qd2', 'Nc6', 'Bc4', 'Bd7', 'O-O-O', 'Rc8',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Фундамент Дракона (2... d6)',
        explanation:
          'Контролируем e5 и готовим фианкетто королевского слона после размена в центре.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Открываем линию c (3... cxd4)',
        explanation:
          'Меняем фланговую пешку c на центральную d, получая полуоткрытую линию c для ладьи.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Атака пешки e4 (4... Nf6)',
        explanation:
          'Развиваем коня с темпом на e4, заставляя белых защититься ходом Nc3.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Схема Дракона! (5... g6)',
        explanation:
          'Готовим слона на g7, откуда он будет простреливать всю большую диагональ h8–a1.',
        arrows: [{ orig: 'g7', dest: 'g6', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Слон-дракон на g7 (6... Bg7)',
        explanation:
          'Главная фигура варианта Дракона занимает большую диагональ. Нельзя спешить с 6... Ng4? из-за шаха 7. Bb5+!',
        whyNotAlternative:
          'На 6... Ng4? следует тактический удар 7. Bb5+ Bd7 8. Qxg4! с потерей фигуры.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Ng4',
            refutationSan: 'Bb5+',
            reason:
              'Классическая ловушка! После 6... Ng4? белые дают шах 7. Bb5+ и выигрывают фигуру после 7... Bd7 8. Qxg4! Развивайте слона 6... Bg7.',
          },
        ],
      },
      13: {
        conceptTitle: 'Быстрая рокировка (7... O-O)',
        explanation:
          'Уводим короля и готовим ...Nc6 с давлением на центр и ферзевый фланг.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Развитие коня (8... Nc6)',
        explanation:
          'Давим на центрального коня d4 и готовим переброску ...Ne5–c4.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Подготовка линии c (9... Bd7)',
        explanation:
          'Соединяем ладьи и освобождаем поле c8 для королевской ладьи или ферзя.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Ладья на линию c! (10... Rc8)',
        explanation:
          'Занимаем главную атакующую вертикаль, беря под рентген слона c4 и короля белых.',
        arrows: [
          { orig: 'a8', dest: 'c8', brush: 'green' },
          { orig: 'c8', dest: 'c4', brush: 'red' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Классическая табия Югославской атаки',
      explanation:
        'Чёрные готовы прыгнуть ...Ne5–c4 или ...Nxd4 и наступать пешками на ферзевом фланге в гонке против h4–h5 белых.',
      arrows: [
        { orig: 'c6', dest: 'e5', brush: 'blue' },
        { orig: 'e5', dest: 'c4', brush: 'blue' },
      ],
    },
  },
  {
    id: 'sicilian-dragon-yugoslav-ooo',
    name: 'Югославская атака (9. O-O-O)',
    shortName: 'Югославская (9. O-O-O d5)',
    eco: 'B76',
    defenseGroup: 'yugoslav',
    tier: 1,
    poolShare: 24,
    description:
      'Наказываем белых за отказ от 9. Bc4 немедленным контрударом по центру 9... d5!',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6',
      'Be3', 'Bg7', 'f3', 'O-O', 'Qd2', 'Nc6', 'O-O-O', 'd5', 'exd5', 'Nxd5',
    ],
    blackAnnotations: {
      17: {
        conceptTitle: 'Контрудар по центру! (9... d5)',
        explanation:
          'Раз белые не взяли под контроль поле d5 ходом Bc4, чёрные немедленно взрывают центр ходом 9... d5!',
        whyNotAlternative:
          '9... Bd7 также надёжно, но 9... d5 сразу решает все дебютные проблемы.',
        arrows: [{ orig: 'd6', dest: 'd5', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'Bd7',
            note: '9... Bd7 — надёжное развитие, но немедленный прорыв 9... d5 наказывает белых за отказ от контроля центра ходом Bc4.',
          },
        ],
      },
      19: {
        conceptTitle: 'Вскрытие большой диагонали (10... Nxd5)',
        explanation:
          'После 10. exd5 Nxd5 слон g7 оживает, а центр полностью разменян к выгоде чёрных.',
        arrows: [{ orig: 'f6', dest: 'd5', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Центр вскрыт в пользу чёрных',
      explanation:
        'После 11. Nxc6 bxc6 чёрные имеют открытую линию b и мощного слона g7 против длинной рокировки белых.',
      arrows: [{ orig: 'a8', dest: 'b8', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-dragon-classic',
    name: 'Классическая система (6. Be2)',
    shortName: 'Классическая (6. Be2)',
    eco: 'B72',
    defenseGroup: 'classic',
    tier: 1,
    poolShare: 18,
    description:
      'Позиционная борьба с односторонними рокировками: ставим слона на e6, а коня перебрасываем на c4 через a5.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6',
      'Be2', 'Bg7', 'Be3', 'Nc6', 'O-O', 'O-O', 'Nb3', 'Be6', 'f4', 'Na5',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Слон на большую диагональ (6... Bg7)',
        explanation:
          'Без раннего Bc4 или f3 слон спокойно занимает позицию на g7.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Давление на d4 (7... Nc6)',
        explanation:
          'Выводим коня и усиливаем контроль центральных полей d4 и e5.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Короткая рокировка (8... O-O)',
        explanation:
          'Король уходит на g8, соединяя ладьи.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Контроль c4 и d5 (9... Be6)',
        explanation:
          'Развиваем слона, беря под прицел пункт c4 и центр.',
        arrows: [
          { orig: 'c8', dest: 'e6', brush: 'green' },
          { orig: 'e6', dest: 'c4', brush: 'yellow' },
        ],
      },
      19: {
        conceptTitle: 'Маршрут на форпост c4 (10... Na5)',
        explanation:
          'Ключевой маневр Классического Дракона: конь стремится на c4 или к размену коня b3.',
        arrows: [
          { orig: 'c6', dest: 'a5', brush: 'green' },
          { orig: 'a5', dest: 'c4', brush: 'blue' },
        ],
        bookAlternatives: [
          {
            san: 'Rc8',
            note: '10... Rc8 — крепкий ход ладьёй на полуоткрытую линию. Ходом 10... Na5 чёрные сразу борются за ключевой пункт c4.',
          },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Оккупация пункта c4',
      explanation:
        'Чёрные прочно контролируют ферзевый фланг (...Nc4, ...Rc8) и готовы встретить атаку белых на королевском.',
      arrows: [{ orig: 'a5', dest: 'c4', brush: 'green' }],
    },
  },
  {
    id: 'sicilian-dragon-levenfish',
    name: 'Атака Левенфиша (6. f4)',
    shortName: 'Левенфиш (6. f4 Nc6)',
    eco: 'B71',
    defenseGroup: 'levenfish',
    tier: 2,
    poolShare: 14,
    description:
      'Останавливаем прорыв e5 ходом 6... Nc6, переходим в крепкую структуру с контролем белых полей и двумя слонами.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6',
      'f4', 'Nc6', 'Nxc6', 'bxc6', 'e5', 'Nd7', 'exd6', 'exd6', 'Be3', 'Be7',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Защита от тычка e5! (6... Nc6)',
        explanation:
          'Против 6. f4 нельзя играть 6... Bg7? из-за 7. e5! Сначала усиливаем контроль поля e5 ходом 6... Nc6.',
        whyNotAlternative:
          'На 6... Bg7? белые прорываются 7. e5 с темпом и перевесом.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Bg7',
            refutationSan: 'e5',
            reason:
              'Главная ловушка Левенфиша! После 6... Bg7? удар 7. e5 сбивает коня f6 с неприятной атакой. Сначала берите под контроль e5 ходом 6... Nc6!',
          },
        ],
      },
      13: {
        conceptTitle: 'Усиление центра (7... bxc6)',
        explanation:
          'Бьём пешкой к центру, получая полуоткрытую линию b и укрепляя d5.',
        arrows: [{ orig: 'b7', dest: 'c6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Отступление коня (8... Nd7)',
        explanation:
          'Уводим коня на гибкую позицию: отсюда он пойдёт на f6 или c5, а пешка e5 будет подорвана.',
        arrows: [{ orig: 'f6', dest: 'd7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Освобождаем слона (9... exd6)',
        explanation:
          'После размена на d6 открываются диагонали для обоих слонов чёрных.',
        arrows: [{ orig: 'e7', dest: 'd6', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Подготовка рокировки (10... Be7)',
        explanation:
          'Развиваем слона и готовим ...O-O и ...d5.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Сбалансированная позиция с линией b',
      explanation:
        'Чёрные спокойно рокируют, ставят ладью на b8 и давят на ферзевый фланг белых, проводя ...d5 или ...Nf6–d5.',
      arrows: [{ orig: 'e8', dest: 'g8', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-dragon-fianchetto',
    name: 'Позиционное фианкетто (6. g3)',
    shortName: 'Фианкетто (6. g3)',
    eco: 'B70',
    defenseGroup: 'classic',
    tier: 3,
    poolShare: 10,
    description:
      'Спокойная позиционная схема: быстро развиваемся (...Bg7, ...O-O, ...Nc6, ...Bd7, ...Rc8) и перехватываем линию c.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6',
      'g3', 'Bg7', 'Bg2', 'O-O', 'O-O', 'Nc6', 'Nde2', 'Bd7', 'h3', 'Rc8',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Слон на g7 (6... Bg7)',
        explanation:
          'Симметрично выводим слона на большую диагональ.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Быстрая рокировка (7... O-O)',
        explanation:
          'Уводим короля и готовим развитие ферзевого фланга.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Давление на d4 (8... Nc6)',
        explanation:
          'Вынуждаем коня d4 определиться — обычно белые отступают на e2.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Соединяем ладьи (9... Bd7)',
        explanation:
          'Готовим выход ладьи на c8 и переброску ...Ne5–c4.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Контроль линии c (10... Rc8)',
        explanation:
          'Занимаем полуоткрытую вертикаль c с отличной игрой на ферзевом фланге.',
        arrows: [{ orig: 'a8', dest: 'c8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Свободная фигурная игра',
      explanation:
        'Чёрные легко уравняли и готовы к маневру ...Qa5 и ...Ne5–c4 с давлением на ферзевом фланге.',
      arrows: [{ orig: 'c6', dest: 'e5', brush: 'blue' }],
    },
  },
];

const built = buildBlackRepertoire({
  openingId: 'sicilian-dragon',
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  rootTitle: 'Сицилианская: Вариант Дракона',
  rootExplanation:
    'После 1. e4 c5 2. Nf3 2... d6 переходим в вариант Дракона (5... g6 и 6... Bg7) с острейшей встречной игрой по большой диагонали и линии c.',
  branches: BRANCH_SPECS,
});

export const SICILIAN_DRAGON_ROOT_FEN = built.rootFen;
export const SICILIAN_DRAGON_ROOT_ID = built.rootId;
export const SICILIAN_DRAGON_BRANCHES = built.branches;
export const SICILIAN_DRAGON_NODES = built.graph;
export const SICILIAN_DRAGON_COLD_START_MAP = built.coldStartMap;
export const SICILIAN_DRAGON_ALL_DECISION_IDS = built.allDecisionIds;
export const SICILIAN_DRAGON_BRANCH_DECISION_IDS = built.branchDecisionIds;

export const SICILIAN_DRAGON_PLANS: Record<string, MiddlegamePlan> = {
  'sicilian-dragon-yugoslav-bc4': makePlan({
    branchId: 'sicilian-dragon-yugoslav-bc4',
    structureName: 'Разносторонние рокировки в Югославской атаке',
    keyBreak: '...Ne5–c4, ...Rxc3 и ...b5–b4',
    whitePlan: [
      'Белые атакуют на королевском фланге ходами h4–h5, Bh6 и g4.',
    ],
    blackCounterplay:
      'Перебрасываем коня на c4 (...Ne5–c4), готовы пожертвовать качество ...Rxc3 ради вскрытия короля белых и прорыва ...Qa5.',
    planArrows: [
      { orig: 'c6', dest: 'e5', brush: 'green' },
      { orig: 'c8', dest: 'c3', brush: 'red' },
    ],
    planHighlights: [{ square: 'c3', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какая классическая позиционная жертва используется чёрными в Югославской атаке?',
        options: [
          {
            label: 'Жертва качества на c3 (...Rxc3) для разрушения прикрытия короля и пешки e4',
            explanation: 'Верно! После ...Rxc3 белые пешки сдваиваются, а слон g7 и ферзь на a5 создают матовые угрозы.',
          },
          {
            label: 'Жертва пешки ...b5–b4 ради захвата поля d4',
            explanation: 'Ферзевый фланг белых вскрывается быстрее через жертву качества на c3 и давление по линии «c».',
          },
          {
            label: 'Размен слона g7 на коня d4 и переход к эндшпилю',
            explanation: 'Слон g7 — главный козырь чёрных, отдавать его за коня без особой причины невыгодно.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'На какое ключевое поле ферзевого фланга стремится конь с c6?',
        options: [
          {
            label: 'На c4 (через e5), атакуя ферзя, слона e3 и пешку b2',
            explanation: 'Точно! Конь на c4 парализует взаимодействие фигур белых.',
          },
          {
            label: 'На h5',
            explanation: 'На h5 конь не участвует в контратаке на белого короля.',
          },
          {
            label: 'На d8',
            explanation: 'Отступать назад при острой гонке темпов недопустимо.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Как чёрные тормозят пешку h белых, если она дошла до h5?',
        options: [
          {
            label: 'Меняются ...Nxh5 или играют ...h5 (с идеей ...Nxh5)',
            explanation: 'Верно! Нельзя допускать h5xg6 с вскрытием линии h против короля.',
          },
          {
            label: 'Двигают пешку ...g6–g5',
            explanation: 'После g5 белые часто жертвуют фигуру или вскрывают линию h ходом h6.',
          },
          {
            label: 'Игнорируют угрозу и уходят королём на f8',
            explanation: 'Линия h всё равно вскроется с решающим эффектом.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-dragon-yugoslav-ooo': makePlan({
    branchId: 'sicilian-dragon-yugoslav-ooo',
    structureName: 'Вскрытый центр после 9... d5',
    keyBreak: '...Be6, ...Rc8 и давление по линии b',
    whitePlan: [
      'Белые пытаются удержать центр и разменять слона g7 (Bh6).',
    ],
    blackCounterplay:
      'После 11. Nxc6 bxc6 переводим ладью на b8, ставим ферзя на a5 и атакуем короля c1 по открытым линиям b и c.',
    planArrows: [
      { orig: 'a8', dest: 'b8', brush: 'green' },
      { orig: 'd8', dest: 'a5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'b2', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Почему ход 9... d5 так силён именно в ответ на 9. O-O-O (без 9. Bc4)?',
        options: [
          {
            label: 'Потому что белые не контролируют поле d5 слоном с c4',
            explanation: 'Верно! Центр мгновенно вскрывается в пользу чёрных.',
          },
          {
            label: 'Потому что пешка d5 защищена ферзём a5',
            explanation: 'Ферзь ещё на d8; удар основан на том, что на e4 и d4 возникает перегрузка.',
          },
          {
            label: 'Потому что пешка e4 не защищена и сразу падает',
            explanation: 'Пешка e4 защищена конём c3, но центр вскрывается за счёт перегрузки фигур на линиях «d» и «e».',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую линию открывает для ладьи взятие ...bxc6 после Nxc6?',
        options: [
          {
            label: 'Полуоткрытую линию b прямо на короля c1',
            explanation: 'Точно! Ладья b8 и слон g7 создают мощное давление на пункт b2.',
          },
          {
            label: 'Линию a',
            explanation: 'Пешка a7 остаётся на месте.',
          },
          {
            label: 'Линию f',
            explanation: 'Взятие идёт на ферзевом фланге.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какая фигура чёрных резко усиливается после размена центра 10. exd5 Nxd5?',
        options: [
          {
            label: 'Слон g7, получивший свободную диагональ h8–a1',
            explanation: 'Верно! Слон напрямую давит на ферзевый фланг белых.',
          },
          {
            label: 'Ладья f8',
            explanation: 'Ладья f8 пока защищает пешку f7.',
          },
          {
            label: 'Король g8',
            explanation: 'Король просто спокойно стоит в укрытии.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-dragon-classic': makePlan({
    branchId: 'sicilian-dragon-classic',
    structureName: 'Классическая борьба за поле c4',
    keyBreak: '...Nc4, ...Rc8 и ...d5',
    whitePlan: [
      'Белые надвигают пешки на королевском фланге (f4–f5, g4, Qh4).',
    ],
    blackCounterplay:
      'Занимаем конем поле c4, ставим ладьи на c8 и d8 и встречаем атаку белых контрударом в центре ...d5.',
    planArrows: [
      { orig: 'a5', dest: 'c4', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Зачем конь в Классическом Драконе идёт на край доски ходом 10... Na5?',
        options: [
          {
            label: 'Чтобы занять ключевой форпост на c4 (или разменять активного коня b3)',
            explanation: 'Верно! С поля c4 конь давит на e3 и b2.',
          },
          {
            label: 'Чтобы немедленно сыграть ...b5 и атаковать ферзя',
            explanation: 'Ферзь стоит на d1, а главная цель манёвра Na5 — форпост на c4.',
          },
          {
            label: 'Чтобы освободить поле c6 для ферзя или слона',
            explanation: 'На c6 лучше не ставить фигуры — главная цель коня именно поле c4.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какой контрудар в центре помогает чёрным остановить фланговую атаку f4–f5?',
        options: [
          {
            label: 'Подрыв ...d6–d5 при поддержке фигур',
            explanation: 'Точно! Контрудар в центре всегда охлаждает фланговое наступление.',
          },
          {
            label: 'Ход ...g6–g5',
            explanation: 'Ослабление прикрытия короля только ускорит атаку белых.',
          },
          {
            label: 'Ход ...h7–h6',
            explanation: 'Создаёт зацепку для пешки g4–g5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую вертикаль занимают ладьи чёрных в Классическом Драконе?',
        options: [
          {
            label: 'Полуоткрытую линию c (Rc8)',
            explanation: 'Верно! Ладья c8 поддерживает коня c4 и атакует c2.',
          },
          {
            label: 'Линию h',
            explanation: 'Линия h закрыта.',
          },
          {
            label: 'Линию g',
            explanation: 'Там стоит свой король.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-dragon-levenfish': makePlan({
    branchId: 'sicilian-dragon-levenfish',
    structureName: 'Два слона и линия b против центра белых',
    keyBreak: '...Rb8, ...O-O и ...d5',
    whitePlan: [
      'Белые пытаются использовать перевес в пространстве и атаковать по линии f.',
    ],
    blackCounterplay:
      'Рокируем, захватываем открытую линию b ладьёй (...Rb8), ставим слонов на e7 и f6/e6 и давим на пешку b2.',
    planArrows: [
      { orig: 'a8', dest: 'b8', brush: 'green' },
      { orig: 'd6', dest: 'd5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'b2', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Как правильно реагировать на 6. f4 в варианте Дракона?',
        options: [
          {
            label: 'Играть 6... Nc6, беря под контроль поле e5 и избегая 7. e5',
            explanation: 'Верно! Без 6... Nc6 ход 6... Bg7? наталкивается на сильный удар 7. e5.',
          },
          {
            label: 'Играть 6... Bg7, игнорируя пешку e4',
            explanation: 'После 7. e5 конь f6 попадает под атаку.',
          },
          {
            label: 'Играть 6... e5',
            explanation: 'Слишком ослабляет поле d5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какая открытая вертикаль достаётся чёрным после 7. Nxc6 bxc6?',
        options: [
          {
            label: 'Открытая линия b для ладьи (Rb8)',
            explanation: 'Точно! Давление по линии b компенсирует сдвоенные пешки.',
          },
          {
            label: 'Линия a',
            explanation: 'Пешка a7 на месте.',
          },
          {
            label: 'Линия g',
            explanation: 'Король рокирует на g8.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда переходит конь с d7 после 10... Be7 и рокировки?',
        options: [
          {
            label: 'На c5 или e5 с активной игрой в центре',
            explanation: 'Верно! Оба поля дают коню отличную активность.',
          },
          {
            label: 'На f8',
            explanation: 'Пассивное отступление без причины.',
          },
          {
            label: 'На b8',
            explanation: 'Конь только мешает ладье b8.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-dragon-fianchetto': makePlan({
    branchId: 'sicilian-dragon-fianchetto',
    structureName: 'Симметричное фианкетто со встречной игрой по линии c',
    keyBreak: '...Qa5, ...Ne5–c4 и ...b5',
    whitePlan: [
      'Белые пытаются развить инициативу в центре (Be3, Qd2) или провести f4.',
    ],
    blackCounterplay:
      'Переводим коня на e5–c4, выводим ферзя на a5/b6 и надвигаем ...b5–b4 на ферзевом фланге.',
    planArrows: [
      { orig: 'c6', dest: 'e5', brush: 'green' },
      { orig: 'b7', dest: 'b5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Где главная зона активности чёрных против системы 6. g3?',
        options: [
          {
            label: 'На ферзевом фланге (...Rc8, ...Qa5, ...Ne5–c4, ...b5)',
            explanation: 'Верно! Слон g7 и ладья c8 отлично поддерживают наступление на ферзевом фланге.',
          },
          {
            label: 'На королевском фланге ходами ...g5–g4',
            explanation: 'Там у белых крепкая структура с Bg2.',
          },
          {
            label: 'В центре путём ...e7–e5 на 11-м ходу',
            explanation: 'Поле d5 тогда станет слишком слабым.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Зачем чёрные ставят слона на d7 и ладью на c8?',
        options: [
          {
            label: 'Чтобы соединить ладьи и создать давление по полуоткрытой линии c',
            explanation: 'Точно! Это классическая координация в Драконе.',
          },
          {
            label: 'Чтобы сразу пойти слоном на h3',
            explanation: 'Слон d7 работает и по диагонали c8–h3, но прежде всего освобождает c8.',
          },
          {
            label: 'Чтобы защитить пешку e7',
            explanation: 'Пешка e7 в безопасности.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какое поле является идеальным форпостом для коня чёрных после ...Ne5?',
        options: [
          {
            label: 'Поле c4',
            explanation: 'Верно! Оттуда конь давит на ферзевый фланг белых.',
          },
          {
            label: 'Поле d4 в центре',
            explanation: 'Поле d4 обычно контролируется белыми, а вот c4 становится идеальной стоянкой для коня.',
          },
          {
            label: 'Поле f5 на королевском фланге',
            explanation: 'В Драконе при Bg2 у белых конь атакует именно ферзевый фланг с поля c4.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
};

export const SICILIAN_DRAGON_DECK: OpeningDeck = {
  id: 'sicilian-dragon',
  familyId: 'sicilian-defense',
  title: 'Сицилианская: Дракон',
  shortTitle: 'Дракон (5... g6)',
  subtitle: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6',
  playerColor: 'black',
  ecoRange: 'B70–B79',
  description:
    'Классический вариант Дракона: Югославская атака (9. Bc4 и 9. O-O-O), Классическая (6. Be2), Левенфиш (6. f4) и Позиционное фианкетто (6. g3).',
  rootId: SICILIAN_DRAGON_ROOT_ID,
  rootFen: SICILIAN_DRAGON_ROOT_FEN,
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  defenseGroups: SICILIAN_DRAGON_DEFENSE_GROUPS,
  branches: SICILIAN_DRAGON_BRANCHES,
  graph: SICILIAN_DRAGON_NODES,
  coldStartMap: SICILIAN_DRAGON_COLD_START_MAP,
  allDecisionIds: SICILIAN_DRAGON_ALL_DECISION_IDS,
  branchDecisionIds: SICILIAN_DRAGON_BRANCH_DECISION_IDS,
  middlegamePlans: SICILIAN_DRAGON_PLANS,
};
