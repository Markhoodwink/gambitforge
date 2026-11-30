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

export const SICILIAN_TAIMANOV_DEFENSE_GROUPS: OpeningDefenseGroup[] = [
  { id: 'english', label: 'Английская 6. Be3', moveHint: '6. Be3' },
  { id: 'classic', label: '6. Be2 / 6. g3', moveHint: '6. Be2 / g3' },
  { id: 'maroczy', label: '5. Nb5 / 6. c4', moveHint: '5. Nb5 / 6. c4' },
  { id: 'anti-e6', label: '3. c3 Алапин', moveHint: '3. c3' },
];

const BRANCH_SPECS: BlackBranchSpec[] = [
  {
    id: 'sicilian-taimanov-english',
    name: 'Английская атака (6. Be3)',
    shortName: 'Английская (6. Be3)',
    eco: 'B48',
    defenseGroup: 'english',
    tier: 1,
    poolShare: 30,
    description:
      'Гибкая схема Тайманова с 5... Qc7, профилактикой 6... a6, связкой 8... Bb4 и контригрой ...Ne5 / ...b5.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7',
      'Be3', 'a6', 'Qd2', 'Nf6', 'O-O-O', 'Bb4', 'f3', 'Ne5', 'Nb3', 'b5',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Фундамент Тайманова (2... e6)',
        explanation:
          'Контролируем d5, открываем чернопольного слона для активной связки Bb4 и избегаем острых линий Найдорфа.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Вскрываем линию c (3... cxd4)',
        explanation:
          'Размен фланговой пешки на центральную.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Ход Тайманова (4... Nc6)',
        explanation:
          'Развиваем коня с давлением на d4, сохраняя гибкость для ...Qc7 и ...Bb4.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Контроль e5 и линии c (5... Qc7)',
        explanation:
          'Ферзь занимает ключевое поле c7, контролируя e5 и готовя ...a6 и ...Bb4.',
        arrows: [{ orig: 'd8', dest: 'c7', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Профилактика прыжка Ndb5! (6... a6)',
        explanation:
          'Обязательный профилактический ход! Без 6... a6 белый конь прыгает на b5 с темпом на ферзя c7 и угрозой Nd6+.',
        whyNotAlternative:
          'На 6... Nf6? следует 7. Ndb5 Qb8 8. f4 с неприятной инициативой белых.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Nf6',
            refutationSan: 'Ndb5',
            reason:
              'Классическая ловушка Тайманова! Без профилактики 6... a6 белый конь прыгает 7. Ndb5 с нападением на ферзя c7 и вторжением на d6!',
          },
        ],
      },
      13: {
        conceptTitle: 'Атака на e4 (7... Nf6)',
        explanation:
          'Теперь 7... Nf6 абсолютно надёжен: поле b5 прикрыто пешкой a6.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Активная связка (8... Bb4)',
        explanation:
          'Связываем защитника пешки e4, создавая угрозу ...Nxe4 или ...Bxc3.',
        arrows: [
          { orig: 'f8', dest: 'b4', brush: 'green' },
          { orig: 'b4', dest: 'c3', brush: 'yellow' },
        ],
      },
      17: {
        conceptTitle: 'Перегруппировка на c4 (9... Ne5)',
        explanation:
          'Конь освобождает диагональ и устремляется на c4 с давлением на e3 и b2.',
        arrows: [
          { orig: 'c6', dest: 'e5', brush: 'green' },
          { orig: 'e5', dest: 'c4', brush: 'blue' },
        ],
      },
      19: {
        conceptTitle: 'Пешечный штурм! (10... b5)',
        explanation:
          'Начинаем встречную атаку на длинную рокировку белых.',
        arrows: [{ orig: 'b7', dest: 'b5', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Мощная контригра на ферзевом фланге',
      explanation:
        'Чёрные готовы сыграть ...Nc4, ...Bb7 и ...Rc8, атакуя белого короля быстрее, чем белые развернутся на королевском.',
      arrows: [{ orig: 'e5', dest: 'c4', brush: 'green' }],
    },
  },
  {
    id: 'sicilian-taimanov-classic',
    name: 'Классическая система (6. Be2)',
    shortName: 'Классическая (6. Be2)',
    eco: 'B49',
    defenseGroup: 'classic',
    tier: 1,
    poolShare: 24,
    description:
      'Развиваемся по схеме ...a6, ...Nf6, ...Bb4 и аккуратно уводим слона на e7 на выпад Na4.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7',
      'Be2', 'a6', 'O-O', 'Nf6', 'Be3', 'Bb4', 'Na4', 'Be7', 'Nxc6', 'bxc6',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Профилактика поля b5 (6... a6)',
        explanation:
          'Контролируем b5 и готовим ...b5 или ...Bb4.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Развитие коня (7... Nf6)',
        explanation:
          'Выводим коня с давлением на e4.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Давление на центр (8... Bb4)',
        explanation:
          'Связываем коня c3, вызывая его на край доски Na4.',
        arrows: [{ orig: 'f8', dest: 'b4', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Аккуратный отход (9... Be7)',
        explanation:
          'Уводим слона от угроз и сохраняем контроль над ключевой диагональю.',
        arrows: [{ orig: 'b4', dest: 'e7', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'O-O',
            note: '9... O-O возможно, но 9... Be7 аккуратно уводит слона из-под нападений и сохраняет контроль над диагональю.',
          },
        ],
      },
      19: {
        conceptTitle: 'Укрепляем центр! (10... bxc6)',
        explanation:
          'Бьём пешкой b к центру, создавая мощный пешечный кулак и открывая линию b для ладьи.',
        arrows: [{ orig: 'b7', dest: 'c6', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Сильный центр и открытая линия b',
      explanation:
        'Чёрные спокойно рокируют, ставят ладью на b8 и готовят освобождающий прорыв ...d5!',
      arrows: [{ orig: 'd7', dest: 'd5', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-taimanov-maroczy',
    name: 'Попытка зажима (5. Nb5 d6 6. c4)',
    shortName: 'Зажим (5. Nb5 d6)',
    eco: 'B46',
    defenseGroup: 'maroczy',
    tier: 1,
    poolShare: 20,
    description:
      'Встречаем 5. Nb5 точным 5... d6 (защищая d6 от шаха конем!), затем развиваемся по схеме «Ежа»: ...a6, ...Be7, ...O-O, ...b6.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nb5', 'd6',
      'c4', 'Nf6', 'N1c3', 'a6', 'Na3', 'Be7', 'Be2', 'O-O', 'O-O', 'b6',
    ],
    blackAnnotations: {
      9: {
        conceptTitle: 'Защита поля d6! (5... d6)',
        explanation:
          'Главный ход против 5. Nb5! Спешить с 5... a6? нельзя из-за шаха 6. Nd6+!',
        whyNotAlternative:
          'После 5... a6? белые дают шах 6. Nd6+, портя структуру чёрных.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'a6',
            refutationSan: 'Nd6+',
            reason:
              'Нельзя сразу прогонять коня 5... a6? — белые дают неприятный шах 6. Nd6+, лишая чёрных рокировки или пары слонов. Сначала 5... d6!',
          },
        ],
      },
      11: {
        conceptTitle: 'Развитие коня (6... Nf6)',
        explanation:
          'Контролируем e4 и d5, переходя к классической схеме «Ежа».',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Отгоняем коня (7... a6)',
        explanation:
          'Теперь 7... a6 вовремя отбрасывает коня на край доски a3.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Гармоничное развитие (8... Be7)',
        explanation:
          'Готовим рокировку.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Безопасность короля (9... O-O)',
        explanation:
          'Уводим короля и готовим фланговое фианкетто слона c8.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Схема «Ежа» (10... b6)',
        explanation:
          'Готовим ...Bb7, выстраивая знаменитую неуязвимую крепость «Ёж».',
        arrows: [
          { orig: 'b7', dest: 'b6', brush: 'green' },
          { orig: 'c8', dest: 'b7', brush: 'blue' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Крепость «Ёж» построена',
      explanation:
        'План чёрных: ...Bb7, ...Rc8, ...Qc7, ...Rfe8 и подготовка внезапного контрудара ...d5 или ...b5.',
      arrows: [
        { orig: 'c8', dest: 'b7', brush: 'blue' },
        { orig: 'd6', dest: 'd5', brush: 'yellow' },
      ],
    },
  },
  {
    id: 'sicilian-taimanov-fianchetto',
    name: 'Система с фианкетто (6. g3)',
    shortName: 'Фианкетто (6. g3)',
    eco: 'B47',
    defenseGroup: 'classic',
    tier: 2,
    poolShare: 14,
    description:
      'Встречаем 6. g3 профилактикой ...a6, меняемся на d4 и активизируем слона ходом ...Bc5!',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7',
      'g3', 'a6', 'Bg2', 'Nf6', 'O-O', 'Nxd4', 'Qxd4', 'Bc5', 'Bf4', 'd6',
    ],
    blackAnnotations: {
      11: {
        conceptTitle: 'Профилактика (6... a6)',
        explanation:
          'Забираем поле b5 и открываем дорогу к ...Nf6.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Развитие коня (7... Nf6)',
        explanation:
          'Контролируем e4 и готовим размен коней на d4.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Размен в центре (8... Nxd4)',
        explanation:
          'Вызываем ферзя на d4, чтобы выиграть темп активным выходом слона ...Bc5!',
        arrows: [{ orig: 'c6', dest: 'd4', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Активный слон с темпом! (9... Bc5)',
        explanation:
          'Выводим слона на идеальную диагональ с нападением на ферзя d4.',
        arrows: [
          { orig: 'f8', dest: 'c5', brush: 'green' },
          { orig: 'c5', dest: 'd4', brush: 'red' },
        ],
      },
      19: {
        conceptTitle: 'Защита и подготовка ...e5 (10... d6)',
        explanation:
          'Прикрываем c7 и готовим ...e5 или ...O-O.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Активный слон c5 и лёгкая игра',
      explanation:
        'Чёрные спокойно уходят в рокировку (...O-O), ставят слона на d7/e6 и не испытывают никаких проблем.',
      arrows: [{ orig: 'e8', dest: 'g8', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-taimanov-alapin',
    name: 'Отложенный Алапин (3. c3 d5)',
    shortName: 'Отл. Алапин (3. c3 d5)',
    eco: 'B40',
    defenseGroup: 'anti-e6',
    tier: 2,
    poolShare: 12,
    description:
      'Встречаем 3. c3 немедленным ударом по центру 3... d5, получаем свободную фигурную игру и активных слонов.',
    rootReplySan: 'c3',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'e6', 'c3', 'd5', 'exd5', 'exd5', 'd4', 'Nf6',
      'Bb5+', 'Nc6', 'O-O', 'Be7', 'dxc5', 'Bxc5', 'Nbd2', 'O-O', 'Nb3', 'Bb6',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Моментальный контрудар (3... d5)',
        explanation:
          'При пешке на e6 ход 3... d5 работает с удвоенной силой, сразу вскрывая центр.',
        arrows: [{ orig: 'd7', dest: 'd5', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Открытие слона (4... exd5)',
        explanation:
          'Бьём пешкой, чтобы не терять темпы ферзём и мгновенно открыть дорогу белопольному слону c8.',
        arrows: [{ orig: 'e6', dest: 'd5', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Развитие коня (5... Nf6)',
        explanation:
          'Укрепляем центр d5 и готовим рокировку.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Перекрываем шах (6... Nc6)',
        explanation:
          'Закрываемся конем с отличным развитием.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Подготовка рокировки (7... Be7)',
        explanation:
          'Развиваем королевского слона.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Активный слон (8... Bxc5)',
        explanation:
          'Отыгрываем пешку на c5 с темпом, занимая открытую диагональ.',
        arrows: [{ orig: 'e7', dest: 'c5', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Короткая рокировка (9... O-O)',
        explanation:
          'Король в безопасности, фигуры гармонично развиты.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Сохранение диагонали (10... Bb6)',
        explanation:
          'Уводим слона на активную диагональ a7–g1, избегая размена на коня b3.',
        arrows: [{ orig: 'c5', dest: 'b6', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Свободная игра при изолированной пешке d5',
      explanation:
        'Активность фигур чёрных (...Bg4, ...Re8, ...Qd6) полностью компенсирует изолятор d5 и даёт живую контригру.',
      arrows: [
        { orig: 'c8', dest: 'g4', brush: 'blue' },
        { orig: 'f8', dest: 'e8', brush: 'blue' },
      ],
    },
  },
];

const built = buildBlackRepertoire({
  openingId: 'sicilian-taimanov',
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  rootTitle: 'Сицилианская: Вариант Тайманова',
  rootExplanation:
    'После 1. e4 c5 2. Nf3 играем гибкое 2... e6 и 4... Nc6 с выходом ферзя на c7, избегая форсированных ловушек Найдорфа и Дракона.',
  branches: BRANCH_SPECS,
});

export const SICILIAN_TAIMANOV_ROOT_FEN = built.rootFen;
export const SICILIAN_TAIMANOV_ROOT_ID = built.rootId;
export const SICILIAN_TAIMANOV_BRANCHES = built.branches;
export const SICILIAN_TAIMANOV_NODES = built.graph;
export const SICILIAN_TAIMANOV_COLD_START_MAP = built.coldStartMap;
export const SICILIAN_TAIMANOV_ALL_DECISION_IDS = built.allDecisionIds;
export const SICILIAN_TAIMANOV_BRANCH_DECISION_IDS = built.branchDecisionIds;

export const SICILIAN_TAIMANOV_PLANS: Record<string, MiddlegamePlan> = {
  'sicilian-taimanov-english': makePlan({
    branchId: 'sicilian-taimanov-english',
    structureName: 'Английская атака против Тайманова',
    keyBreak: '...Nc4, ...b4 и ...Bb7',
    whitePlan: [
      'Белые ведут атаку на королевском фланге (g4–h4) или уводят короля в безопасность (Kb1).',
    ],
    blackCounterplay:
      'Прыгаем конём на c4, выводим слона на b7 и толкаем ...b4 на ферзевом фланге, опережая атаку белых.',
    planArrows: [
      { orig: 'e5', dest: 'c4', brush: 'green' },
      { orig: 'c8', dest: 'b7', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Почему ход 6... a6 обязателен в Тайманове перед 7... Nf6?',
        options: [
          {
            label: 'Чтобы предотвратить неприятный прыжок 7. Ndb5 с темпом на ферзя c7',
            explanation: 'Верно! Без ...a6 белый конь вторгается на b5 и d6.',
          },
          {
            label: 'Чтобы сразу сделать длинную рокировку',
            explanation: 'В Английской атаке длинную рокировку делают белые.',
          },
          {
            label: 'Чтобы освободить поле a7 для ферзя',
            explanation: 'Ферзь прекрасно стоит на c7.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда переходит конь с e5 на следующем ходу для давления на ферзевый фланг белых?',
        options: [
          {
            label: 'На c4, атакуя слона e3 и пешку b2',
            explanation: 'Точно! Это классическая идея Тайманова.',
          },
          {
            label: 'На g6',
            explanation: 'На королевском фланге конь стоит пассивно.',
          },
          {
            label: 'На d7',
            explanation: 'Назад отступать незачем.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'На каком фланге чёрные создают встречную атаку против 8. O-O-O?',
        options: [
          {
            label: 'На ферзевом фланге (...b5–b4, ...Nc4, линия c)',
            explanation: 'Верно! Там находится белый король.',
          },
          {
            label: 'На королевском фланге (...g5)',
            explanation: 'Там у белых свои силы.',
          },
          {
            label: 'В эндшпиле после немедленного размена ферзей на d2',
            explanation: 'Ферзи здесь нацелены на атаку.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-taimanov-classic': makePlan({
    branchId: 'sicilian-taimanov-classic',
    structureName: 'Сильный центр с пешками c6 и d6/d5',
    keyBreak: '...d5, ...O-O и ...Rb8',
    whitePlan: [
      'Белые пытаются заблокировать ферзевый фланг (c4, b4) и удержать коня c3 от пассивности.',
    ],
    blackCounterplay:
      'Рокируем, ставим ладью на b8 (давление по линии b) и готовим освобождающий удар ...d5.',
    planArrows: [
      { orig: 'a8', dest: 'b8', brush: 'green' },
      { orig: 'd7', dest: 'd5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'b2', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какую выгоду приносит взятие 10... bxc6 (пешкой к центру)?',
        options: [
          {
            label: 'Укрепляет центр, готовит ...d5 и открывает линию b для ладьи',
            explanation: 'Верно! Линия b и плотный центр дают чёрным отличную игру.',
          },
          {
            label: 'Делает пешку c6 слабой и ненужной',
            explanation: 'Наоборот, она поддерживает прорыв ...d5.',
          },
          {
            label: 'Освобождает поле b6 для ферзя и слона',
            explanation: 'Ферзь отлично стоит на c7 — взятие ...bxc6 важно именно для контроля центра и линии «b».',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какой центральный прорыв полностью уравнивает и даёт инициативу чёрным после ...O-O?',
        options: [
          {
            label: 'Прорыв ...d7–d5',
            explanation: 'Точно! Пешка c6 и слон e7 идеально поддерживают ...d5.',
          },
          {
            label: 'Ход ...f7–f5',
            explanation: 'Ослабляет короля без контроля над центром.',
          },
          {
            label: 'Ход ...a6–a5',
            explanation: 'Не затрагивает центр.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Где расположен конь белых после 9. Na4?',
        options: [
          {
            label: 'На краю доски (a4), что даёт чёрным время перехватить инициативу в центре',
            explanation: 'Верно! Конь на a4 часто остаётся вне игры.',
          },
          {
            label: 'На d4, где он доминирует в центре',
            explanation: 'Конь ушёл на край доски (a4), что даёт чёрным время на контрудар ...d5.',
          },
          {
            label: 'На c5, где он блокирует ферзевый фланг',
            explanation: 'Поле c5 надёжно прикрыто, а на a4 конь часто оказывается вне игры.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-taimanov-maroczy': makePlan({
    branchId: 'sicilian-taimanov-maroczy',
    structureName: 'Классический «Ёж» (пешки a6, b6, d6, e6)',
    keyBreak: '...d5 или ...b5 в нужный момент',
    whitePlan: [
      'Белые давят пространством, но не имеют прямых прорывов против эластичной линии «Ежа».',
    ],
    blackCounterplay:
      'Завершаем расстановку (...Bb7, ...Rc8, ...Re8, ...Qc7) и ждём ошибки белых, чтобы взорвать центр ходом ...d5 или ...b5.',
    planArrows: [
      { orig: 'c8', dest: 'b7', brush: 'green' },
      { orig: 'd6', dest: 'd5', brush: 'red' },
    ],
    planHighlights: [{ square: 'd5', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Как называется гибкая оборонительная структура с пешками на a6, b6, d6 и e6?',
        options: [
          {
            label: 'Система «Ёж» — прочная крепость с готовыми прорывами ...d5 и ...b5',
            explanation: 'Верно! «Ёж» не подпускает фигуры белых и болезненно контратакует при случае.',
          },
          {
            label: 'Карлсбадская структура',
            explanation: 'Карлсбадская структура возникает в Ферзевом гамбите.',
          },
          {
            label: 'Каменная стена',
            explanation: 'Каменная стена строится с пешками c6, d5, e6, f5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему на 5. Nb5 нельзя сразу играть 5... a6?',
        options: [
          {
            label: 'Из-за шаха 6. Nd6+, нарушающего координацию и лишающего рокировки',
            explanation: 'Точно! Сначала обязательно 5... d6, прикрывая поле d6.',
          },
          {
            label: 'Из-за мата на c7',
            explanation: 'Мата нет, но шах Nd6+ крайне неприятен.',
          },
          {
            label: 'Теряется пешка a6',
            explanation: 'Пешка защищена, но слабое поле d6 оказывается открытым.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Каких двух прорывов ждут чёрные в системе «Ёж»?',
        options: [
          {
            label: '...d6–d5 или ...b6–b5',
            explanation: 'Верно! Оба подрыва мгновенно активизируют слона b7 и ладьи.',
          },
          {
            label: '...f7–f5 и ...g7–g5',
            explanation: 'Это опасно для собственного короля.',
          },
          {
            label: '...h7–h5 и ...a6–a5',
            explanation: 'Крайние пешки не вскрывают центр.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-taimanov-fianchetto': makePlan({
    branchId: 'sicilian-taimanov-fianchetto',
    structureName: 'Свободная фигурная игра с активным слоном c5',
    keyBreak: '...O-O, ...e5 и давление по линии c',
    whitePlan: [
      'Белые стремятся отыграть темпы на слоне c5 (Na4 или b4) и укрепить диагональ a1–h8.',
    ],
    blackCounterplay:
      'Завершаем развитие (...O-O, ...Bd7, ...Rc8) и пользуемся тем, что пешка d6/e6 надёжно защищена, готовя ...Ne5.',
    planArrows: [
      { orig: 'e8', dest: 'g8', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'f2', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Зачем чёрные разменяли коней на d4 на 8-м ходу в системе с 6. g3?',
        options: [
          {
            label: 'Чтобы вывести слона на c5 с темпом, нападая на ферзя d4',
            explanation: 'Верно! Слон занимает отличную диагональ a7–g1 бесплатно по времени.',
          },
          {
            label: 'Чтобы сразу пойти ферзём на b6',
            explanation: 'Ферзь уже активно стоит на c7.',
          },
          {
            label: 'Чтобы упростить позицию к ничьей на 10-м ходу',
            explanation: 'Чёрные получают живую, полноценную игру.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда уходит слон c5, если белые сыграют Na4?',
        options: [
          {
            label: 'На a7, сохраняя давление по диагонали a7–g1',
            explanation: 'Точно! На a7 слон остаётся неуязвимым и активным.',
          },
          {
            label: 'На f8 обратно',
            explanation: 'Отступление назад теряет активность.',
          },
          {
            label: 'На e7, чтобы не мешать движению пешки b5',
            explanation: 'На a7 слон сохраняет активную диагональ a7–g1, не теряя темпа на пассивный отход.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую вертикаль занимает ладья чёрных после рокировки?',
        options: [
          {
            label: 'Полуоткрытую линию c (Rc8)',
            explanation: 'Верно! Это стандартная вертикаль для ладьи в Тайманове.',
          },
          {
            label: 'Линию h',
            explanation: 'Линия h закрыта.',
          },
          {
            label: 'Линию a',
            explanation: 'По линии a нет объектов атаки.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-taimanov-alapin': makePlan({
    branchId: 'sicilian-taimanov-alapin',
    structureName: 'Изолированная ферзевая пешка d5 у чёрных',
    keyBreak: '...Bg4, ...Re8 и фигурная атака на короля',
    whitePlan: [
      'Белые стремятся заблокировать поле d4 конем и выменять лёгкие фигуры, чтобы перейти в эндшпиль против пешки d5.',
    ],
    blackCounterplay:
      'Играем максимально активно: ...Bg4, ...Re8, ...Qd6/c7 и атакуем королевский фланг, не допуская разменов.',
    planArrows: [
      { orig: 'c8', dest: 'g4', brush: 'green' },
      { orig: 'f8', dest: 'e8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Какова главная стратегия при наличии изолированной пешки d5 в миттельшпиле?',
        options: [
          {
            label: 'Избегать разменов лёгких фигур и атаковать на королевском фланге (...Bg4, ...Re8, ...Qd6)',
            explanation: 'Верно! Изолированная пешка даёт пространство и свободу фигурам для атаки.',
          },
          {
            label: 'Как можно быстрее разменять все фигуры и перейти в пешечный эндшпиль',
            explanation: 'В эндшпиле изолятор d5 становится слабостью.',
          },
          {
            label: 'Уйти в глухую оборону на 7-й горизонтали',
            explanation: 'Пассивность при изоляторе губительна.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Зачем на 10. Nb3 слон отходит именно на b6, а не меняется?',
        options: [
          {
            label: 'Чтобы сохранить атакующего слона на сильной диагонали a7–g1',
            explanation: 'Точно! Размен на пассивного коня b3 отдал бы белым контроль над диагональю.',
          },
          {
            label: 'Чтобы защитить пешку b7',
            explanation: 'Пешка b7 не атакована.',
          },
          {
            label: 'Чтобы сразу пойти слоном на a5',
            explanation: 'На b6 слон стоит значительно лучше.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда выгодно вывести белопольного слона c8 в этой позиции?',
        options: [
          {
            label: 'На g4, связывая коня f3 и усиливая давление на центр',
            explanation: 'Верно! Связка на f3 мешает белым комфортно консолидироваться.',
          },
          {
            label: 'На d7',
            explanation: 'На d7 слон слишком пассивен.',
          },
          {
            label: 'На f5, чтобы контролировать поле e4',
            explanation: 'На f5 слон не создаёт связки на f3, тогда как на g4 он сразу сковывает фигуры белых.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
};

export const SICILIAN_TAIMANOV_DECK: OpeningDeck = {
  id: 'sicilian-taimanov',
  familyId: 'sicilian-defense',
  title: 'Сицилианская: Тайманов',
  shortTitle: 'Тайманов (2... e6)',
  subtitle: '1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6',
  playerColor: 'black',
  ecoRange: 'B40–B49',
  description:
    'Гибкий вариант Тайманова: Английская атака (6. Be3), Классическая (6. Be2), Зажим (5. Nb5 d6 6. c4), Фианкетто (6. g3) и Отложенный Алапин (3. c3 d5).',
  rootId: SICILIAN_TAIMANOV_ROOT_ID,
  rootFen: SICILIAN_TAIMANOV_ROOT_FEN,
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  defenseGroups: SICILIAN_TAIMANOV_DEFENSE_GROUPS,
  branches: SICILIAN_TAIMANOV_BRANCHES,
  graph: SICILIAN_TAIMANOV_NODES,
  coldStartMap: SICILIAN_TAIMANOV_COLD_START_MAP,
  allDecisionIds: SICILIAN_TAIMANOV_ALL_DECISION_IDS,
  branchDecisionIds: SICILIAN_TAIMANOV_BRANCH_DECISION_IDS,
  middlegamePlans: SICILIAN_TAIMANOV_PLANS,
};
