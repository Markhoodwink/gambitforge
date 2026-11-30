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

export const SICILIAN_ACC_DRAGON_DEFENSE_GROUPS: OpeningDefenseGroup[] = [
  { id: 'open', label: 'Открытый 5. Nc3', moveHint: '5. Nc3' },
  { id: 'maroczy', label: 'Зажим Мароци 5. c4', moveHint: '5. c4' },
  { id: 'rossolimo', label: 'Россолимо 3. Bb5', moveHint: '3. Bb5' },
  { id: 'anti-nc6', label: '3. c3 / 3. Nc3', moveHint: '3. c3 / Nc3' },
];

const BRANCH_SPECS: BlackBranchSpec[] = [
  {
    id: 'sicilian-acc-dragon-open',
    name: 'Открытый Ускоренный дракон (5. Nc3)',
    shortName: 'Открытый (5. Nc3)',
    eco: 'B35',
    defenseGroup: 'open',
    tier: 1,
    poolShare: 28,
    description:
      'Пропускаем ход ...d6, чтобы одним ударом провести освобождающий прорыв ...d5 в центре!',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6', 'Nc3', 'Bg7',
      'Be3', 'Nf6', 'Bc4', 'O-O', 'Bb3', 'a5', 'f3', 'd5', 'exd5', 'Nb4',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Идея Ускоренного дракона (2... Nc6)',
        explanation:
          'Развиваем коня до ...d6, оставляя за собой право сразу прорваться ...d5 в один приём.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Размен в центре (3... cxd4)',
        explanation:
          'Вскрываем полуоткрытую линию c.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Ускоренное фианкетто (4... g6)',
        explanation:
          'Готовим слона на g7, экономя темп на ходе ...d6.',
        arrows: [{ orig: 'g7', dest: 'g6', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Слон на большой диагонали (5... Bg7)',
        explanation:
          'Давим на центр и ферзевый фланг белых.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Нападение на e4 (6... Nf6)',
        explanation:
          'Развиваем коня и готовим быструю рокировку.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Спокойная рокировка (7... O-O)',
        explanation:
          'Не спешите с 7... Ng4? — сначала надёжно укройте короля на g8!',
        whyNotAlternative:
          'После 7... Ng4? следует 8. Nxc6! и далее Bb5+ или Bxf7+.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Ng4',
            refutationSan: 'Nxc6',
            reason:
              'Преждевременный прыжок 7... Ng4? опровергается тактикой 8. Nxc6! и слабостью пункта f7. Сначала спокойно рокируйте 7... O-O.',
          },
        ],
      },
      15: {
        conceptTitle: 'Нажим на слона b3 (8... a5)',
        explanation:
          'Создаём угрозу ...a4, отвлекая фигуры белых перед центральным ударом ...d5.',
        arrows: [
          { orig: 'a7', dest: 'a5', brush: 'green' },
          { orig: 'a5', dest: 'a4', brush: 'blue' },
        ],
      },
      17: {
        conceptTitle: 'Прорыв в один темп! (9... d5)',
        explanation:
          'Главная идея Ускоренного дракона: освобождающий удар ...d5 выполнен сразу за один ход!',
        arrows: [{ orig: 'd7', dest: 'd5', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Контригра на d5 (10... Nb4)',
        explanation:
          'Отыгрываем пешку d5 с прекрасной фигурной игрой и давлением на ферзевом фланге.',
        arrows: [
          { orig: 'c6', dest: 'b4', brush: 'green' },
          { orig: 'b4', dest: 'd5', brush: 'yellow' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Блистательное уравнение через ...d5',
      explanation:
        'Чёрные без труда отыгрывают пешку на d5, а слон g7 и пешка a5 гарантируют комфортный миттельшпиль.',
      arrows: [{ orig: 'b4', dest: 'd5', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-acc-dragon-maroczy',
    name: 'Зажим Мароци (5. c4)',
    shortName: 'Мароци (5. c4)',
    eco: 'B38',
    defenseGroup: 'maroczy',
    tier: 1,
    poolShare: 26,
    description:
      'Встречаем зажим Мароци надёжной расстановкой ...Bg7, ...Nf6, ...d6, ...Bd7 и меняем пару коней на d4.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6', 'c4', 'Bg7',
      'Be3', 'Nf6', 'Nc3', 'O-O', 'Be2', 'd6', 'O-O', 'Bd7', 'Qd2', 'Nxd4',
    ],
    blackAnnotations: {
      9: {
        conceptTitle: 'Слон на g7 против зажима (5... Bg7)',
        explanation:
          'Выводим слона на большую диагональ, держа под прицелом коня d4.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'Nf6',
            note: '5... Nf6 — корректная перестановка ходов, ведущая к той же позиции после 6. Nc3 Bg7.',
          },
        ],
      },
      11: {
        conceptTitle: 'Развитие коня (6... Nf6)',
        explanation:
          'Нельзя играть 6... e5? из-за слабости поля d6 и вторжения Nb5!',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'e5',
            refutationSan: 'Nb5',
            reason:
              'Ход 6... e5? оставляет мёртвую дыру на d6 — белый конь немедленно вторгается через 7. Nb5! Развивайтесь 6... Nf6.',
          },
        ],
      },
      13: {
        conceptTitle: 'Быстрая рокировка (7... O-O)',
        explanation:
          'Уводим короля из центра.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Профилактика и выход слона (8... d6)',
        explanation:
          'Закрываем поле e5 и открываем белопольного слона c8.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Подготовка размена (9... Bd7)',
        explanation:
          'Соединяем ладьи и готовим ...Nxd4 с ...Bc6.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Упрощение в стеснённой позиции (10... Nxd4)',
        explanation:
          'При нехватке пространства выгодно разменять пару лёгких фигур перед переводом слона на c6.',
        arrows: [{ orig: 'c6', dest: 'd4', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Солидная крепость против Мароци',
      explanation:
        'План чёрных: ...Bc6 с давлением на e4, ...Nd7–c5 и подготовка флангового подрыва ...a5–a4 или ...f5.',
      arrows: [
        { orig: 'd7', dest: 'c6', brush: 'blue' },
        { orig: 'f6', dest: 'd7', brush: 'blue' },
      ],
    },
  },
  {
    id: 'sicilian-acc-dragon-rossolimo',
    name: 'Атака Россолимо (3. Bb5 g6)',
    shortName: 'Россолимо (3. Bb5 g6)',
    eco: 'B31',
    defenseGroup: 'rossolimo',
    tier: 1,
    poolShare: 24,
    description:
      'Встречаем 3. Bb5 фианкетто на g7, прорываемся 8... d5 и занимаем мощный форпост 9... Ne4!',
    rootReplySan: 'Bb5',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'Nc6', 'Bb5', 'g6', 'O-O', 'Bg7', 'Re1', 'Nf6',
      'c3', 'O-O', 'd4', 'cxd4', 'cxd4', 'd5', 'e5', 'Ne4', 'Nc3', 'Nxc3',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Фианкетто против Россолимо (3... g6)',
        explanation:
          'Укрепляем контроль поля d4 и не боимся размена на c6 (отыграем ...bxc6 или ...dxc6 с отличной игрой).',
        arrows: [{ orig: 'g7', dest: 'g6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Выход слона (4... Bg7)',
        explanation:
          'Усиливаем контроль центральной диагонали.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Контратака на e4 (5... Nf6)',
        explanation:
          'Развиваем коня и готовим рокировку.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Короткая рокировка (6... O-O)',
        explanation:
          'Король в безопасности, ладья готова к борьбе в центре.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Размен центра (7... cxd4)',
        explanation:
          'Готовим немедленный уравнивающий прорыв ...d5!',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Удар по центру! (8... d5)',
        explanation:
          'Захватываем долю центра, вызывая пешечную цепь e5 с ослаблением поля e4.',
        arrows: [{ orig: 'd7', dest: 'd5', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Центральный форпост (9... Ne4)',
        explanation:
          'Не отступайте на пассивное поле g4 — прыгайте на e4 с отличной игрой!',
        arrows: [{ orig: 'f6', dest: 'e4', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Ng4',
            refutationSan: 'h3',
            reason:
              'Конь на g4 попадает под темп 10. h3 и отступает на пассивное поле h6. Занимайте сильный форпост 9... Ne4!',
          },
        ],
      },
      19: {
        conceptTitle: 'Портим структуру или вскрываем c6 (10... Nxc3)',
        explanation:
          'После 11. bxc3 чёрные давят на отсталую пешку c3 и ослабленные поля на ферзевом фланге.',
        arrows: [{ orig: 'e4', dest: 'c3', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Слабость на c3 под прицелом',
      explanation:
        'Чёрные развивают ...Bf5/...Bg4, ...Na5–c4 и ...Rc8, атакуя пешку c3.',
      arrows: [{ orig: 'c6', dest: 'a5', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-acc-dragon-alapin',
    name: 'Отложенный Алапин (3. c3 Nf6)',
    shortName: 'Отл. Алапин (3. c3)',
    eco: 'B30',
    defenseGroup: 'anti-nc6',
    tier: 2,
    poolShare: 12,
    description:
      'Вызываем 4. e5, отступаем конём на центральное поле d5 и подрываем центр ходом ...d6.',
    rootReplySan: 'c3',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'Nc6', 'c3', 'Nf6', 'e5', 'Nd5', 'd4', 'cxd4',
      'cxd4', 'd6', 'Bc4', 'Nb6', 'Bb5', 'dxe5', 'Nxe5', 'Bd7', 'Nxd7', 'Qxd7',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Атака на e4 (3... Nf6)',
        explanation:
          'Провоцируем 4. e5, чтобы потом подорвать выдвинутый центр.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Центральный форпост (4... Nd5)',
        explanation:
          'Только на d5! Ход 4... Ne4? ловится пешкой 5. d3.',
        arrows: [{ orig: 'f6', dest: 'd5', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Ne4',
            refutationSan: 'd3',
            reason:
              'Конь на e4 пойман пешкой 5. d3! Всегда отступайте на центральное поле d5.',
          },
        ],
      },
      9: {
        conceptTitle: 'Вскрытие центра (5... cxd4)',
        explanation:
          'Меняемся на d4 перед подрывом ...d6.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Подрыв клина e5 (6... d6)',
        explanation:
          'Разрушаем центр белых, оставляя им изолированную пешку d4.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Отступление с темпом (7... Nb6)',
        explanation:
          'Конь уходит и атакует слона c4.',
        arrows: [{ orig: 'd5', dest: 'b6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Ликвидация клина (8... dxe5)',
        explanation:
          'Окончательно разрушаем центральную связку пешек белых.',
        arrows: [{ orig: 'd6', dest: 'e5', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Снятие связки (9... Bd7)',
        explanation:
          'Меняем активного коня e5.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Перехват контроля (10... Qxd7)',
        explanation:
          'Соединяем ладьи и готовим давление на изолятор d4.',
        arrows: [{ orig: 'd8', dest: 'd7', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Изолятор на d4 в руках чёрных',
      explanation:
        'Знакомая и выгодная структура: ...e6, ...Be7, ...O-O и давление по линии d на пешку d4.',
      arrows: [{ orig: 'e7', dest: 'e6', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-acc-dragon-3nc3',
    name: 'Вариант трёх коней (3. Nc3 g6)',
    shortName: 'Три коня (3. Nc3 g6)',
    eco: 'B30',
    defenseGroup: 'anti-nc6',
    tier: 3,
    poolShare: 10,
    description:
      'Встречаем 3. Nc3 фианкетто, а после 4. d4 выходим на комфортное уравнение с прорывом ...d5!',
    rootReplySan: 'Nc3',
    canonicalMoves: [
      'e4', 'c5', 'Nf3', 'Nc6', 'Nc3', 'g6', 'd4', 'cxd4', 'Nxd4', 'Bg7',
      'Be3', 'Nf6', 'Be2', 'O-O', 'O-O', 'd5', 'exd5', 'Nxd5', 'Nxd5', 'Qxd5',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Ускоренное фианкетто (3... g6)',
        explanation:
          'Готовим слона на g7, усиливая контроль центрального поля d4.',
        arrows: [{ orig: 'g7', dest: 'g6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Открытая позиция (4... cxd4)',
        explanation:
          'Вскрываем линию c для контратаки.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Слон на g7 (5... Bg7)',
        explanation:
          'Занимаем большую диагональ.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Атака пешки e4 (6... Nf6)',
        explanation:
          'Развиваем коня и готовим ...O-O и ...d5.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Короткая рокировка (7... O-O)',
        explanation:
          'Король в укрытии, центральный прорыв полностью готов.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Уравнивающий прорыв (8... d5)',
        explanation:
          'Освобождающий удар по центру в духе Ускоренного дракона.',
        arrows: [{ orig: 'd7', dest: 'd5', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Активизация коня (9... Nxd5)',
        explanation:
          'Бьём в центре, открывая диагональ слону g7.',
        arrows: [{ orig: 'f6', dest: 'd5', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Центральный ферзь (10... Qxd5)',
        explanation:
          'Ферзь активно стоит в центре с угрозой на g2/a2 и отличной координацией ладей.',
        arrows: [{ orig: 'd8', dest: 'd5', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Абсолютное равенство',
      explanation:
        'Чёрные без малейших проблем решили все дебютные задачи, опережая белых по активности слона g7.',
      arrows: [{ orig: 'c8', dest: 'e6', brush: 'blue' }],
    },
  },
];

const built = buildBlackRepertoire({
  openingId: 'sicilian-accelerated-dragon',
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  rootTitle: 'Сицилианская: Ускоренный дракон',
  rootExplanation:
    'После 1. e4 c5 2. Nf3 играем 2... Nc6 и ...g6, экономя на ходе ...d6 ради быстрого прорыва ...d5!',
  branches: BRANCH_SPECS,
});

export const SICILIAN_ACC_DRAGON_ROOT_FEN = built.rootFen;
export const SICILIAN_ACC_DRAGON_ROOT_ID = built.rootId;
export const SICILIAN_ACC_DRAGON_BRANCHES = built.branches;
export const SICILIAN_ACC_DRAGON_NODES = built.graph;
export const SICILIAN_ACC_DRAGON_COLD_START_MAP = built.coldStartMap;
export const SICILIAN_ACC_DRAGON_ALL_DECISION_IDS = built.allDecisionIds;
export const SICILIAN_ACC_DRAGON_BRANCH_DECISION_IDS = built.branchDecisionIds;

export const SICILIAN_ACC_DRAGON_PLANS: Record<string, MiddlegamePlan> = {
  'sicilian-acc-dragon-open': makePlan({
    branchId: 'sicilian-acc-dragon-open',
    structureName: 'Открытый центр после ...d5',
    keyBreak: '...Nxd5, ...Be6 и давление по линии c',
    whitePlan: [
      'Белые пытаются удержать лишнюю пешку временно или уйти в длинную рокировку.',
    ],
    blackCounterplay:
      'Отыгрываем пешку конем на d5 (11. a3 Nxd5), ставим слона на e6 и ладью на c8 с отличной игрой.',
    planArrows: [
      { orig: 'b4', dest: 'd5', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd5', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'В чём главное стратегическое отличие Ускоренного дракона от обычного Дракона?',
        options: [
          {
            label: 'Чёрные не тратят темп на ...d6 и проводят освобождающий прорыв ...d5 за один приём',
            explanation: 'Верно! Это избавляет чёрных от затяжной обороны в Югославской атаке.',
          },
          {
            label: 'Чёрные делают длинную рокировку на 6-м ходу',
            explanation: 'Король рокирует на королевский фланг.',
          },
          {
            label: 'Чёрные отдают слона g7 за коня b1',
            explanation: 'Слон g7 — главная фигура расстановки.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Зачем чёрные играют 8... a5 перед прорывом 9... d5?',
        options: [
          {
            label: 'Чтобы создать угрозу ...a4 слону b3 и ослабить контроль над полем d5',
            explanation: 'Точно! Это вынуждает белых считаться с ферзевым флангом.',
          },
          {
            label: 'Чтобы захватить пространство и сыграть ...b5–b4',
            explanation: 'После 8... a5 чёрные прежде всего создают тактическую угрозу ...a4 слону b3 перед ...d5.',
          },
          {
            label: 'Чтобы пожертвовать пешку a5',
            explanation: 'Пешка a5 сохраняет силу и давит на фланг.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему ход 7... Ng4? в этом варианте проигрывает?',
        options: [
          {
            label: 'Из-за тактического удара 8. Nxc6! с нападением на ферзя и слабостью f7',
            explanation: 'Верно! Сначала нужно обезопасить короля рокировкой 7... O-O.',
          },
          {
            label: 'Из-за ответа 8. Bxf7+ Kxf7 9. Ng5+ с атакой на короля',
            explanation: 'Жертва на f7 здесь не проходит — решающий тактический удар именно 8. Nxc6!',
          },
          {
            label: 'Потому что конь блокирует слона g7',
            explanation: 'Проблема сугубо тактическая: 8. Nxc6!',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-acc-dragon-maroczy': makePlan({
    branchId: 'sicilian-acc-dragon-maroczy',
    structureName: 'Структура Мароци (пешки c4 и e4 у белых)',
    keyBreak: '...Bc6, ...a5–a4 или ...f5',
    whitePlan: [
      'Белые удерживают пространственный перевес и давят по линиям c и d.',
    ],
    blackCounterplay:
      'Переводим слона на c6, коня на d7–c5 и атакуем центр ходами ...a5–a4 или подрывом ...f7–f5.',
    planArrows: [
      { orig: 'd7', dest: 'c6', brush: 'green' },
      { orig: 'f6', dest: 'd7', brush: 'blue' },
    ],
    planHighlights: [{ square: 'e4', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Почему в структуре Мароци выгодно разменять коня ходом 10... Nxd4?',
        options: [
          {
            label: 'При нехватке пространства размены облегчают защиту и освобождают слона c6',
            explanation: 'Верно! Чем меньше фигур, тем сложнее белым давить по пространству.',
          },
          {
            label: 'Чтобы выиграть пешку e4 на следующем ходу',
            explanation: 'Пешка e4 защищена.',
          },
          {
            label: 'Чтобы открыть линию h',
            explanation: 'Размен происходит в центре.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какой главный позиционный грех нельзя допускать на 6-м ходу против Мароци?',
        options: [
          {
            label: 'Ход 6... e5?, оставляющий мёртвую дыру на d6 под вторжение Nb5',
            explanation: 'Точно! Поле d5 можно отдать только если d6 надёжно защищено, но без e5.',
          },
          {
            label: 'Короткую рокировку',
            explanation: 'Рокировка абсолютно обязательна.',
          },
          {
            label: 'Развитие слона на d7',
            explanation: 'Слон d7–c6 — стандартный маршрут.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какой фланговый подрыв чёрные часто готовят в эндшпиле/миттельшпиле против Мароци?',
        options: [
          {
            label: '...a7–a5–a4 или ...f7–f5 с подрывом базы e4/c4',
            explanation: 'Верно! Подрыв с флангов расшатывает зажим Мароци.',
          },
          {
            label: '...g6–g5',
            explanation: 'Ослабление короля без давления на центр невыгодно.',
          },
          {
            label: '...b7–b6',
            explanation: 'Пассивно и ослабляет диагональ a8–h1.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-acc-dragon-rossolimo': makePlan({
    branchId: 'sicilian-acc-dragon-rossolimo',
    structureName: 'Атака на ослабленную пешку c3',
    keyBreak: '...Na5–c4, ...Rc8 и ...Bf5',
    whitePlan: [
      'Белые пытаются укрепить центр (Be3) и перебросить ферзя на королевский фланг.',
    ],
    blackCounterplay:
      'Выводим слона на f5 или g4, перебрасываем коня ...Na5–c4 и давим ладьёй на слабую пешку c3.',
    planArrows: [
      { orig: 'c6', dest: 'a5', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c3', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какая главная пешечная слабость возникает у белых после 10... Nxc3 11. bxc3?',
        options: [
          {
            label: 'Отсталая пешка c3 на полуоткрытой линии c',
            explanation: 'Верно! Чёрные легко атакуют её ладьёй c8 и конём a5–c4.',
          },
          {
            label: 'Пешка f2',
            explanation: 'Пешка f2 защищена.',
          },
          {
            label: 'Пешка h2',
            explanation: 'Королевский фланг не ослаблен.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему на 9. e5 нужно прыгать 9... Ne4 вместо 9... Ng4?',
        options: [
          {
            label: 'На g4 конь попадает под темп 10. h3 и отступает на край доски h6',
            explanation: 'Точно! Конь на e4 занимает доминирующий центральный форпост.',
          },
          {
            label: 'На g4 конь попадает под связку Re1 и теряет связь с центром',
            explanation: 'На g4 конь отгоняется простым ходом 10. h3 и вынужден уйти на край доски h6.',
          },
          {
            label: 'На g4 конь мешает выходу слона c8 на f5',
            explanation: 'Слону конь не мешает, но после 10. h3 конь с g4 отбрасывается на пассивное поле h6.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда стремится второй конь чёрных с c6 в этой структуре?',
        options: [
          {
            label: 'На a5 и c4, блокируя ферзевый фланг белых',
            explanation: 'Верно! С поля c4 конь атакует всю позицию белых.',
          },
          {
            label: 'На b8',
            explanation: 'Нет смысла отступать назад.',
          },
          {
            label: 'На d8',
            explanation: 'С d8 конь никуда не попадает.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-acc-dragon-alapin': makePlan({
    branchId: 'sicilian-acc-dragon-alapin',
    structureName: 'Давление на изолированную пешку d4',
    keyBreak: '...e6, ...Be7, ...O-O и ...Rad8',
    whitePlan: [
      'Белые пытаются развить активность фигур и перевести ладьи на линии c и e.',
    ],
    blackCounterplay:
      'Блокируем пешку d4 и переходим в выгодный эндшпиль, атакуя изолятор d4 ладьями и слонами.',
    planArrows: [
      { orig: 'e7', dest: 'e6', brush: 'green' },
      { orig: 'a8', dest: 'd8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd4', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какая слабость остаётся у белых в конце дебютной линии Отложенного Алапина?',
        options: [
          {
            label: 'Изолированная пешка на d4',
            explanation: 'Верно! Линии c и e открыты, пешку d4 приходится защищать фигурами.',
          },
          {
            label: 'Пешка h2',
            explanation: 'Королевский фланг белых крепок.',
          },
          {
            label: 'Сдвоенные пешки на линии f',
            explanation: 'Пешки королевского фланга в порядке.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему на 4. e5 нельзя отвечать 4... Ne4?',
        options: [
          {
            label: 'После 5. d3 конь на e4 пойман — поля отступления отняты',
            explanation: 'Точно! Конь должен отступать только на d5.',
          },
          {
            label: 'После 5. Qa4+ белые выигрывают пешку c5',
            explanation: 'Чёрные теряют не пешку, а целого коня на e4 после 5. d3.',
          },
          {
            label: 'Теряется пешка c5',
            explanation: 'Пешка c5 защищена, но гибнет конь.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Как чёрным лучше развиваться после 10... Qxd7?',
        options: [
          {
            label: 'Сыграть ...e6, ...Be7, ...O-O и поставить ладьи на d8 и c8',
            explanation: 'Верно! Это создаёт максимальное давление на изолятор d4.',
          },
          {
            label: 'Надвинуть пешки ...g5 и ...h5',
            explanation: 'Раннее ослабление короля в эндшпильной структуре опасно.',
          },
          {
            label: 'Перевести короля на f8 и атаковать по линии «h»',
            explanation: 'В эндшпиле при изоляторе d4 важнее гармоничное развитие ладей на центральные линии d8 и c8.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-acc-dragon-3nc3': makePlan({
    branchId: 'sicilian-acc-dragon-3nc3',
    structureName: 'Свободный центр со слоном g7',
    keyBreak: '...Be6, ...Rad8 и ...Qa5',
    whitePlan: [
      'Белые пытаются выиграть темпы на ферзе d5 ходом Bf3 и развить ладьи на d1 и e1.',
    ],
    blackCounterplay:
      'Уводим ферзя на a5/d6, развиваем слона на e6 или g4 и полностью контролируем диагональ h8–a1.',
    planArrows: [
      { orig: 'c8', dest: 'e6', brush: 'green' },
      { orig: 'a8', dest: 'd8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'b2', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Как чёрным реагировать, если белые сыграют Bf3 с нападением на ферзя d5?',
        options: [
          {
            label: 'Отвести ферзя на активное поле a5 (или d6) с давлением на ферзевый фланг',
            explanation: 'Верно! На a5 ферзь не мешает своим ладьям и давит на a2.',
          },
          {
            label: 'Отвести ферзя на d8 обратно',
            explanation: 'Пассивное отступление теряет инициативу.',
          },
          {
            label: 'Перекрыться ходом ...e5, оставляя ферзя в центре',
            explanation: 'Ход ...e5 навсегда ослабит поле d5 и закроет слона g7.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда лучше вывести белопольного слона в этой структуре?',
        options: [
          {
            label: 'На e6 или f5 (с давлением на центр и c2)',
            explanation: 'Точно! Оба поля гармонично развивают слона.',
          },
          {
            label: 'На b7 после ...b6',
            explanation: 'Это замедлит развитие и ослабит c6.',
          },
          {
            label: 'Оставить на c8 до эндшпиля',
            explanation: 'Слон нужен в игре уже сейчас.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему прорыв 8... d5 так легко уравнивает против 3. Nc3?',
        options: [
          {
            label: 'Слон g7 и конь f6 идеально поддерживают пункт d5',
            explanation: 'Верно! Центр вскрывается при полном развитии фигур чёрных.',
          },
          {
            label: 'Потому что белые ослабили диагональ a7–g1 ходом Bc4',
            explanation: 'Белые не играли Bc4 — их слон на e2, и главный фактор именно поддержка d5 слоном g7 и конём f6.',
          },
          {
            label: 'Потому что у белых не развит ферзевый фланг и конь c3 связан',
            explanation: 'На доске равенство по темпам, но гармоничное расположение g7+f6 позволяет сразу провести ...d5.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
};

export const SICILIAN_ACCELERATED_DRAGON_DECK: OpeningDeck = {
  id: 'sicilian-accelerated-dragon',
  familyId: 'sicilian-defense',
  title: 'Сицилианская: Ускоренный дракон',
  shortTitle: 'Уск. дракон (2... Nc6)',
  subtitle: '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 g6',
  playerColor: 'black',
  ecoRange: 'B30–B39',
  description:
    'Гибкий Ускоренный дракон за чёрных: Открытый вариант (5. Nc3), Зажим Мароци (5. c4), Россолимо (3. Bb5 g6), Отложенный Алапин (3. c3) и Три коня (3. Nc3).',
  rootId: SICILIAN_ACC_DRAGON_ROOT_ID,
  rootFen: SICILIAN_ACC_DRAGON_ROOT_FEN,
  rootMovesSan: ['e4', 'c5', 'Nf3'],
  defenseGroups: SICILIAN_ACC_DRAGON_DEFENSE_GROUPS,
  branches: SICILIAN_ACC_DRAGON_BRANCHES,
  graph: SICILIAN_ACC_DRAGON_NODES,
  coldStartMap: SICILIAN_ACC_DRAGON_COLD_START_MAP,
  allDecisionIds: SICILIAN_ACC_DRAGON_ALL_DECISION_IDS,
  branchDecisionIds: SICILIAN_ACC_DRAGON_BRANCH_DECISION_IDS,
  middlegamePlans: SICILIAN_ACC_DRAGON_PLANS,
};
