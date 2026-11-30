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

export const SICILIAN_ANTI_DEFENSE_GROUPS: OpeningDefenseGroup[] = [
  { id: 'c3', label: '2. c3 Алапин', moveHint: '2. c3' },
  { id: 'nc3', label: '2. Nc3 Закрытая / Гран-При', moveHint: '2. Nc3' },
  { id: 'gambits', label: '2. d4 / 2. f4 / 2. b4 Гамбиты', moveHint: '2. d4 / f4 / b4' },
  { id: 'sidelines', label: '2. Bc4 / 2. b3 Боковые', moveHint: '2. Bc4 / b3' },
];

const BRANCH_SPECS: BlackBranchSpec[] = [
  {
    id: 'sicilian-anti-alapin',
    name: 'Вариант Алапина (2. c3 Nf6)',
    shortName: 'Алапин (2. c3 Nf6)',
    eco: 'B22',
    defenseGroup: 'c3',
    tier: 1,
    poolShare: 24,
    description:
      'Вызываем пешку e4 на e5 ходом 2... Nf6, затем подрываем центр ...d6 и меняем активные фигуры.',
    rootReplySan: 'c3',
    canonicalMoves: [
      'e4', 'c5', 'c3', 'Nf6', 'e5', 'Nd5', 'd4', 'cxd4', 'Nf3', 'Nc6',
      'cxd4', 'd6', 'Bc4', 'Nb6', 'Bb5', 'dxe5', 'Nxe5', 'Bd7', 'Nxd7', 'Qxd7',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Контратака по центру (2... Nf6)',
        explanation:
          'Сразу атакуем незащищённую пешку e4, вынуждая её определиться — после e5 она станет объектом подрыва.',
        whyNotAlternative:
          '2... d5 также корректен, но 2... Nf6 точнее: заманивает пешку на e5 и открывает удобную фигурную игру.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'd5',
            note: '2... d5 — равноценный главный ход против Алапина, сразу подрывает центр. Мы учим 2... Nf6, чтобы выманить пешку e5 и атаковать её позже.',
          },
        ],
      },
      5: {
        conceptTitle: 'Центральный форпост коня (3... Nd5)',
        explanation:
          'Конь занимает сильную центральную позицию на d5 и готовит подрыв ...d6 и ...Nc6.',
        arrows: [{ orig: 'f6', dest: 'd5', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Ne4',
            refutationSan: 'd3',
            reason: 'Конь на e4 пойман — поля d6 и f6 отняты пешкой e5! Отступайте на d5.',
          },
        ],
      },
      7: {
        conceptTitle: 'Вскрываем линию c (4... cxd4)',
        explanation:
          'Меняемся на d4, чтобы после 5. Nf3 Nc6 создать давление на центральные пешки белых.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Давление на d4 (5... Nc6)',
        explanation:
          'Развиваем коня с темпом на d4 и берём под контроль поле e5.',
        arrows: [
          { orig: 'b8', dest: 'c6', brush: 'green' },
          { orig: 'c6', dest: 'd4', brush: 'yellow' },
        ],
      },
      11: {
        conceptTitle: 'Подрыв пешки e5 (6... d6)',
        explanation:
          'Время разрушить передовой клин белых! На 7. Bc4 конь спокойно отойдёт на b6 с темпом.',
        arrows: [
          { orig: 'd7', dest: 'd6', brush: 'green' },
          { orig: 'd6', dest: 'e5', brush: 'yellow' },
        ],
      },
      13: {
        conceptTitle: 'Отступление с атакой слона (7... Nb6)',
        explanation:
          'Конь уходит из-под боя и одновременно атакует слона c4, выигрывая время для завершения развития.',
        arrows: [
          { orig: 'd5', dest: 'b6', brush: 'green' },
          { orig: 'b6', dest: 'c4', brush: 'red' },
        ],
      },
      15: {
        conceptTitle: 'Ликвидация клина e5 (8... dxe5)',
        explanation:
          'Забираем пешку e5, открывая линии для ферзя и слона.',
        arrows: [{ orig: 'd6', dest: 'e5', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Снятие связки (9... Bd7)',
        explanation:
          'Нейтрализуем связку слоном, готовя взятие ферзём и длинную или короткую рокировку.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Перехват контроля (10... Qxd7)',
        explanation:
          'Бьём ферзём, соединяя ладьи и оставляя белых с изолированной пешкой d4.',
        arrows: [{ orig: 'd8', dest: 'd7', brush: 'green' }],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Изолятор на d4 под прицелом',
      explanation:
        'Чёрные полностью уравняли и готовы давить на изолированную пешку d4 ходами ...e6, ...Be7, ...O-O и ...Rad8.',
      arrows: [
        { orig: 'e7', dest: 'e6', brush: 'blue' },
        { orig: 'f8', dest: 'e7', brush: 'blue' },
      ],
      highlights: [{ square: 'd4', brush: 'red' }],
    },
  },
  {
    id: 'sicilian-anti-smith-morra',
    name: 'Гамбит Смит-Морра (2. d4 cxd4 3. c3 dxc3)',
    shortName: 'Смит-Морра (3... dxc3)',
    eco: 'B21',
    defenseGroup: 'gambits',
    tier: 1,
    poolShare: 18,
    description:
      'Принципиально принимаем жертву пешки, перекрываем диагональ ходом 6... e6 и гасим инициативу белых.',
    rootReplySan: 'd4',
    canonicalMoves: [
      'e4', 'c5', 'd4', 'cxd4', 'c3', 'dxc3', 'Nxc3', 'Nc6', 'Nf3', 'd6',
      'Bc4', 'e6', 'O-O', 'Nf6', 'Qe2', 'Be7', 'Rd1', 'e5', 'h3', 'O-O',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Взятие центральной пешки (2... cxd4)',
        explanation:
          'Встречаем 2. d4 прямым разменом — если белые хотят играть гамбит, мы готовы принять вызов.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Принятие гамбита (3... dxc3)',
        explanation:
          'Принимаем пешку! Белые получают развитие за материал, но при точной расстановке ...d6 и ...e6 у них нет прорыва.',
        whyNotAlternative:
          '3... Nf6 переводит в вариант Алапина, но принципиальное принятие даёт чистую лишнюю пешку.',
        arrows: [{ orig: 'd4', dest: 'c3', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'Nf6',
            note: '3... Nf6 — надёжный отказ с переходом в Алапин. Принятие 3... dxc3 принципиальнее: при точном 6... e6 белым трудно доказать компенсацию.',
          },
        ],
      },
      7: {
        conceptTitle: 'Контроль полей d4 и e5 (4... Nc6)',
        explanation:
          'Развиваем коня на лучшее поле, контролируя центр.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Профилактика тычка e5 (5... d6)',
        explanation:
          'Готовим ...e6 и ...Nf6, не давая пешке e4 продвинуться с темпом.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Перекрытие диагонали (6... e6)',
        explanation:
          'Критически важный ход! Закрываем слону c4 путь к пункту f7 и подготавливаем ...Nf6.',
        whyNotAlternative:
          'Спешить с 6... Nf6 нельзя — следует 7. e5 с мощной атакой.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Nf6',
            refutationSan: 'e5',
            reason: 'Ранний 6... Nf6 попадает под сильный тычок 7. e5! Сначала перекройте диагональ слона ходом 6... e6.',
          },
        ],
      },
      13: {
        conceptTitle: 'Развитие королевского коня (7... Nf6)',
        explanation:
          'Теперь 7... Nf6 абсолютно надёжен — пункт e5 защищён пешкой d6 и конём c6.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Подготовка рокировки (8... Be7)',
        explanation:
          'Скромно и надёжно: защищаем короля и готовим ...O-O.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Блокируем линию d (9... e5)',
        explanation:
          'На 9. Rd1 белые грозили 10. e5! Ход 9... e5 наглухо закрывает центр, лишая белых тактических ударов.',
        arrows: [{ orig: 'e6', dest: 'e5', brush: 'green' }],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
      19: {
        conceptTitle: 'Безопасность короля (10... O-O)',
        explanation:
          'Уводим короля в рокировку, сохраняя чистую лишнюю пешку и прочную позицию.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Гамбит обезврежен',
      explanation:
        'Король в безопасности, лишняя пешка сохранена. План чёрных: ...Be6, ...Rc8 и упрощение фигур.',
      arrows: [
        { orig: 'c8', dest: 'e6', brush: 'blue' },
        { orig: 'a8', dest: 'c8', brush: 'blue' },
      ],
    },
  },
  {
    id: 'sicilian-anti-closed',
    name: 'Закрытая Сицилианская (2. Nc3 Nc6 3. g3)',
    shortName: 'Закрытая (3. g3)',
    eco: 'B25',
    defenseGroup: 'nc3',
    tier: 1,
    poolShare: 20,
    description:
      'Фианкеттируем слона на g7, ставим коней на c6 и e7, захватываем d4 и наступаем на ферзевом фланге.',
    rootReplySan: 'Nc3',
    canonicalMoves: [
      'e4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7', 'd3', 'd6',
      'f4', 'e6', 'Nf3', 'Nge7', 'O-O', 'O-O', 'Be3', 'Nd4', 'Qd2', 'Rb8',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Контроль d4 (2... Nc6)',
        explanation:
          'Универсальный развивающий ход против 2. Nc3 — годится и против Закрытой, и против Гран-При.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Симметричное фианкетто (3... g6)',
        explanation:
          'Готовим слона на большую диагональ g7, чтобы давить на ферзевый фланг белых.',
        arrows: [{ orig: 'g7', dest: 'g6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Слон на большой диагонали (4... Bg7)',
        explanation:
          'Слон g7 работает по всей диагонали h8–a1 и усиливает контроль над пунктом d4.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Прочная структура (5... d6)',
        explanation:
          'Укрепляем центральные поля e5 и c5, открывая дорогу белопольному слону.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Схема Ботвинника (6... e6)',
        explanation:
          'Освобождаем поле e7 для коня и блокируем диагональ будущего слона или ферзя белых.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Гибкий конь на e7 (7... Nge7)',
        explanation:
          'С поля e7 конь не перекрывает слона g7, защищает c6 и готов поддержать ...Nd4 или ...f5.',
        arrows: [{ orig: 'g8', dest: 'e7', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Короткая рокировка (8... O-O)',
        explanation:
          'Завершаем развитие королевского фланга перед началом активных операций на ферзевом.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Форпост в центре (9... Nd4)',
        explanation:
          'Занимаем ключевое поле d4 до того, как белые сыграют d4 или Bf2.',
        arrows: [{ orig: 'c6', dest: 'd4', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'b5',
            refutationSan: 'Nxb5',
            reason: 'Пешка b5 ещё не защищена — белые забирают её конём! Сначала захватите центр ходом 9... Nd4 или подготовьте b5 ладьёй Rb8.',
          },
        ],
      },
      19: {
        conceptTitle: 'Подготовка прорыва ...b5 (10... Rb8)',
        explanation:
          'Защищаем пешку b7 и готовим штурм на ферзевом фланге: ...b5–b4.',
        arrows: [
          { orig: 'a8', dest: 'b8', brush: 'green' },
          { orig: 'b7', dest: 'b5', brush: 'blue' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Атака на ферзевом фланге готова',
      explanation:
        'Идеальная расстановка Ботвинника: чёрные толкают ...b5–b4 и вскрывают линии против белых, пока те ещё не начали атаку на короля.',
      arrows: [
        { orig: 'b7', dest: 'b5', brush: 'green' },
        { orig: 'b5', dest: 'b4', brush: 'green' },
      ],
    },
  },
  {
    id: 'sicilian-anti-grand-prix',
    name: 'Атака Гран-При (2. Nc3 Nc6 3. f4)',
    shortName: 'Гран-При (3. f4)',
    eco: 'B23',
    defenseGroup: 'nc3',
    tier: 1,
    poolShare: 15,
    description:
      'Прыгаем конём на d4, отгоняем слона Bb5 и разрушаем центр белых разменом на c3.',
    rootReplySan: 'Nc3',
    canonicalMoves: [
      'e4', 'c5', 'Nc3', 'Nc6', 'f4', 'g6', 'Nf3', 'Bg7', 'Bb5', 'Nd4',
      'O-O', 'a6', 'Bd3', 'd6', 'Nxd4', 'cxd4', 'Ne2', 'e6', 'c3', 'dxc3',
    ],
    blackAnnotations: {
      5: {
        conceptTitle: 'Фианкетто против Гран-При (3... g6)',
        explanation:
          'Слон на g7 контролирует центр d4 и нейтрализует атаку белых по линии f.',
        arrows: [{ orig: 'g7', dest: 'g6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Выход слона (4... Bg7)',
        explanation:
          'Усиливаем давление на центральный квадрат d4.',
        arrows: [{ orig: 'f8', dest: 'g7', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Моментальный прыжок 5... Nd4!',
        explanation:
          'Не позволяем белым испортить нам пешки взятием Bxc6! Конь на d4 сразу атакует слона b5.',
        arrows: [
          { orig: 'c6', dest: 'd4', brush: 'green' },
          { orig: 'd4', dest: 'b5', brush: 'yellow' },
        ],
        commonMistakes: [
          {
            moveSan: 'e6',
            refutationSan: 'Bxc6',
            reason: 'После 5... e6 белые портят структуру разменом на c6. Сразу прыгайте 5... Nd4, перехватывая инициативу!',
          },
        ],
      },
      11: {
        conceptTitle: 'Гоним слона (6... a6)',
        explanation:
          'Заставляем слона определиться, получая темп и пространство на ферзевом фланге.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Укрепляем центр (7... d6)',
        explanation:
          'Открываем белопольного слона и готовим развитие королевского фланга.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Взятие пешкой c5 (8... cxd4)',
        explanation:
          'После 8. Nxd4 бьём пешкой c, открывая полуоткрытую линию c и захватывая пространство.',
        arrows: [{ orig: 'c5', dest: 'd4', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Готовим ...Ne7 и ...O-O (9... e6)',
        explanation:
          'Защищаем пешку d4 и готовим выход коня на e7.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Размен на c3 (10... dxc3)',
        explanation:
          'Упрощаем центр, чтобы после ...Ne7 и ...O-O легко провести ...d5 или ...b5.',
        arrows: [{ orig: 'd4', dest: 'c3', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Инициатива у чёрных',
      explanation:
        'Белые потеряли темпы слоном и конём, а у чёрных сильный слон g7 и свободная игра по линиям c и d.',
      arrows: [
        { orig: 'g8', dest: 'e7', brush: 'blue' },
        { orig: 'd6', dest: 'd5', brush: 'blue' },
      ],
    },
  },
  {
    id: 'sicilian-anti-bowdler',
    name: 'Атака Боулера (2. Bc4 e6)',
    shortName: 'Атака Боулера (2. Bc4)',
    eco: 'B20',
    defenseGroup: 'sidelines',
    tier: 2,
    poolShare: 11,
    description:
      'Тупим слона c4 ходом ...e6, готовим ...d5 с темпом и захватываем полный центр.',
    rootReplySan: 'Bc4',
    canonicalMoves: [
      'e4', 'c5', 'Bc4', 'e6', 'Nc3', 'a6', 'a4', 'Nc6', 'Nf3', 'Nf6',
      'O-O', 'd5', 'exd5', 'exd5', 'Ba2', 'Be7', 'd4', 'O-O', 'Bg5', 'Be6',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Закрываем диагональ слона (2... e6)',
        explanation:
          'Лучший способ наказать ранний выход 2. Bc4: слон упирается в пешку e6 и скоро попадёт под удар ...d5.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Профилактика и захват ферзевого (3... a6)',
        explanation:
          'Берём под контроль поле b5 и готовим ...b5 или ...Nc6.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Развитие коня (4... Nc6)',
        explanation:
          'Развиваем коня и готовим ...Nf6 перед ударом по центру ...d5.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Сначала развитие (5... Nf6)',
        explanation:
          'Подкрепляем центр конём перед тем, как двинуть ...d5.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'd5',
            refutationSan: 'exd5',
            reason: 'Слишком рано для d5 — после 6. exd5 exd5 7. Nxd5 белые выигрывают пешку! Сначала развиваем коня 5... Nf6.',
          },
        ],
      },
      11: {
        conceptTitle: 'Удар по центру! (6... d5)',
        explanation:
          'Теперь ...d5 полностью готов — захватываем центр и прогоняем слона c4.',
        arrows: [
          { orig: 'd7', dest: 'd5', brush: 'green' },
          { orig: 'd5', dest: 'c4', brush: 'red' },
        ],
      },
      13: {
        conceptTitle: 'Симметричный центр (7... exd5)',
        explanation:
          'Бьём пешкой, освобождая белопольного слона c8 и удерживая пешечный центр.',
        arrows: [{ orig: 'e6', dest: 'd5', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Развитие слона (8... Be7)',
        explanation:
          'Готовим рокировку и защищаем коня f6 от будущей связки.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Безопасность короля (9... O-O)',
        explanation:
          'Уводим короля из центра.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Прочная защита центра (10... Be6)',
        explanation:
          'Укрепляем пешку d5 и завершаем развитие всех лёгких фигур.',
        arrows: [{ orig: 'c8', dest: 'e6', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Полный порядок в развитии',
      explanation:
        'Чёрные без труда уравняли и перехватили пространство. Дальнейший план: ...c4 или ...Re8 и давление по линии e.',
      arrows: [{ orig: 'c5', dest: 'c4', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-anti-f4',
    name: 'Немедленный Гран-При (2. f4 d5)',
    shortName: 'Ранний 2. f4 d5',
    eco: 'B21',
    defenseGroup: 'gambits',
    tier: 2,
    poolShare: 6,
    description:
      'Встречаем 2. f4 немедленным контрударом в центре 2... d5, развиваем фигуры с темпом и уходим в длинную рокировку.',
    rootReplySan: 'f4',
    canonicalMoves: [
      'e4', 'c5', 'f4', 'd5', 'exd5', 'Nf6', 'Bb5+', 'Bd7', 'Bxd7+', 'Qxd7',
      'c4', 'e6', 'dxe6', 'Qxe6+', 'Qe2', 'Qxe2+', 'Nxe2', 'Nc6', 'O-O', 'O-O-O',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Контрудар по центру (2... d5)',
        explanation:
          'Ослабление диагонали e1–h4 ходом 2. f4 позволяет чёрным сразу ударить по центру.',
        arrows: [{ orig: 'd7', dest: 'd5', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Фигурная игра вместо ферзя (3... Nf6)',
        explanation:
          'Не выводим ферзя на d5 под темп Nc3 — развиваем коня и скоро отыграем пешку с перевесом.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'Qxd5',
            refutationSan: 'Nc3',
            reason: 'Взятие ферзём дарит белым бесплатный темп 4. Nc3. Играйте 3... Nf6, сохраняя активную фигурную игру!',
          },
        ],
      },
      7: {
        conceptTitle: 'Закрываемся от шаха (4... Bd7)',
        explanation:
          'Предлагаем размен белопольных слонов, что выгодно чёрным из-за слабости белых полей.',
        arrows: [{ orig: 'c8', dest: 'd7', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Взятие ферзём (5... Qxd7)',
        explanation:
          'Ферзь здесь неуязвим и контролирует центр.',
        arrows: [{ orig: 'd8', dest: 'd7', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Подрыв центра (6... e6)',
        explanation:
          'Немедленно атакуем выдвинутую пешку d5, открывая линии для фигур.',
        arrows: [{ orig: 'e7', dest: 'e6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Отыгрыш с шахом (7... Qxe6+)',
        explanation:
          'Забираем пешку с шахом, не давая белым консолидироваться.',
        arrows: [{ orig: 'd7', dest: 'e6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Переход в лучший эндшпиль (8... Qxe2+)',
        explanation:
          'Меняем ферзей, после чего слабости белых на d4 и e4 станут хроническими.',
        arrows: [{ orig: 'e6', dest: 'e2', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Атака на слабое поле d4 (9... Nc6)',
        explanation:
          'Конь стремится на d4 или b4 с давлением на лагерь белых.',
        arrows: [
          { orig: 'b8', dest: 'c6', brush: 'green' },
          { orig: 'c6', dest: 'd4', brush: 'yellow' },
        ],
      },
      19: {
        conceptTitle: 'Мощная длинная рокировка (10... O-O-O)',
        explanation:
          'Ладья сразу встаёт на открытую линию d, а король в полной безопасности.',
        arrows: [{ orig: 'e8', dest: 'c8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Преимущество в эндшпиле',
      explanation:
        'Чёрные опережают соперника в развитии и полностью контролируют линию d и поле d4.',
      arrows: [{ orig: 'd8', dest: 'd3', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-anti-wing',
    name: 'Фланговый гамбит (2. b4 cxb4)',
    shortName: 'Фланговый гамбит (2. b4)',
    eco: 'B20',
    defenseGroup: 'gambits',
    tier: 3,
    poolShare: 3,
    description:
      'Принимаем фланговую пешку, наносим ответный удар 3... d5 и аккуратно прикрываем пункт c7.',
    rootReplySan: 'b4',
    canonicalMoves: [
      'e4', 'c5', 'b4', 'cxb4', 'a3', 'd5', 'exd5', 'Qxd5', 'Nf3', 'e5',
      'axb4', 'Bxb4', 'c3', 'Be7', 'Na3', 'Nf6', 'Nb5', 'Na6', 'Be2', 'O-O',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Принимаем фланговую жертву (2... cxb4)',
        explanation:
          'Забираем пешку, чтобы в нужный момент ударить по центру.',
        arrows: [{ orig: 'c5', dest: 'b4', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Контрудар по центру (3... d5)',
        explanation:
          'Вместо жадного 3... bxa3 сразу вскрываем центр, используя отсталость белых.',
        arrows: [{ orig: 'd7', dest: 'd5', brush: 'green' }],
      },
      7: {
        conceptTitle: 'Активный ферзь (4... Qxd5)',
        explanation:
          'Забираем пешку ферзём, так как конь c3 ещё не вышел (белые не могут сыграть Nc3 с темпом из-за связки или c3).',
        arrows: [{ orig: 'd8', dest: 'd5', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Захват пространства (5... e5)',
        explanation:
          'Строим мощный центр и открываем чернопольного слона.',
        arrows: [{ orig: 'e7', dest: 'e5', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Сохраняем лишнюю пешку (6... Bxb4)',
        explanation:
          'Забираем пешку слоном с угрозой ...Nc6 и рокировки.',
        arrows: [{ orig: 'f8', dest: 'b4', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Надёжное отступление (7... Be7)',
        explanation:
          'Убираем слона в безопасное место, готовя быструю рокировку.',
        arrows: [{ orig: 'b4', dest: 'e7', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Развитие и защита e5 (8... Nf6)',
        explanation:
          'Развиваем коня и укрепляем центр.',
        arrows: [{ orig: 'g8', dest: 'f6', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Защита вилки на c7! (9... Na6)',
        explanation:
          'Важнейший защитный ход! Конь прикрывает поле c7 от вилки Nb5–c7.',
        arrows: [{ orig: 'b8', dest: 'a6', brush: 'green' }],
        commonMistakes: [
          {
            moveSan: 'O-O',
            refutationSan: 'Nc7',
            reason: 'Зевок вилки 10. Nc7 на ферзя d5 и ладью a8! Защищайте поле c7 ходом 9... Na6.',
          },
        ],
      },
      19: {
        conceptTitle: 'Короткая рокировка (10... O-O)',
        explanation:
          'Теперь все слабости прикрыты, король в безопасности, а лишняя пешка остаётся у чёрных.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Чистая лишняя пешка',
      explanation:
        'Чёрные отразили фланговую авантюру, сохранив лишний материал и крепкий центр e5.',
      arrows: [{ orig: 'c8', dest: 'd7', brush: 'blue' }],
    },
  },
  {
    id: 'sicilian-anti-snyder',
    name: 'Вариант Снайдера (2. b3 Nc6)',
    shortName: 'Снайдер (2. b3 Nc6)',
    eco: 'B20',
    defenseGroup: 'sidelines',
    tier: 3,
    poolShare: 3,
    description:
      'Закрываем диагональ белому слону b2 ходом ...e5, развиваем коня на e7 и готовим контригру на королевском фланге.',
    rootReplySan: 'b3',
    canonicalMoves: [
      'e4', 'c5', 'b3', 'Nc6', 'Bb2', 'e5', 'Nf3', 'd6', 'Bb5', 'Nge7',
      'O-O', 'a6', 'Bxc6+', 'Nxc6', 'd3', 'Be7', 'Nbd2', 'O-O', 'Nc4', 'f5',
    ],
    blackAnnotations: {
      3: {
        conceptTitle: 'Гибкий ответ (2... Nc6)',
        explanation:
          'Развиваем коня и берём под контроль поля d4 и e5.',
        arrows: [{ orig: 'b8', dest: 'c6', brush: 'green' }],
      },
      5: {
        conceptTitle: 'Блокируем слона b2! (3... e5)',
        explanation:
          'Главный стратегический приём против b3+Bb2: пешка e5 превращает слона b2 в «высокую пешку».',
        arrows: [{ orig: 'e7', dest: 'e5', brush: 'green' }],
        bookAlternatives: [
          {
            san: 'e6',
            note: '3... e6 — крепкий ход, но 3... e5 наглухо закрывает диагональ белому слону b2!',
          },
        ],
      },
      7: {
        conceptTitle: 'Укрепляем центр (4... d6)',
        explanation:
          'Защищаем пешку e5 и открываем слона c8.',
        arrows: [{ orig: 'd7', dest: 'd6', brush: 'green' }],
      },
      9: {
        conceptTitle: 'Защита от сдвоения (5... Nge7)',
        explanation:
          'Конь готов поддержать c6 и освобождает дорогу для ...f5 в будущем.',
        arrows: [{ orig: 'g8', dest: 'e7', brush: 'green' }],
      },
      11: {
        conceptTitle: 'Вопрос слону (6... a6)',
        explanation:
          'Заставляем слона b5 определиться с разменом.',
        arrows: [{ orig: 'a7', dest: 'a6', brush: 'green' }],
      },
      13: {
        conceptTitle: 'Взятие без ущерба структуре (7... Nxc6)',
        explanation:
          'Конь гармонично занимает c6, а у чёрных преимущество двух слонов.',
        arrows: [{ orig: 'e7', dest: 'c6', brush: 'green' }],
      },
      15: {
        conceptTitle: 'Завершаем развитие (8... Be7)',
        explanation:
          'Готовим рокировку.',
        arrows: [{ orig: 'f8', dest: 'e7', brush: 'green' }],
      },
      17: {
        conceptTitle: 'Короткая рокировка (9... O-O)',
        explanation:
          'Соединяем ладьи перед активной игрой на королевском фланге.',
        arrows: [{ orig: 'e8', dest: 'g8', brush: 'green' }],
      },
      19: {
        conceptTitle: 'Атакующий подрыв ...f5 (10... f5)',
        explanation:
          'Начинаем наступление на королевском фланге, пользуясь тем, что слон b2 выключен из игры.',
        arrows: [{ orig: 'f7', dest: 'f5', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Два слона и атака на короля',
      explanation:
        'Чёрные захватили инициативу на королевском фланге, а белопольный слон соперника на b2 упирается в собственный барьер.',
      arrows: [{ orig: 'f5', dest: 'f4', brush: 'blue' }],
    },
  },
];

const built = buildBlackRepertoire({
  openingId: 'sicilian-anti',
  rootMovesSan: ['e4', 'c5'],
  rootTitle: 'Сицилианская защита: Анти-сицилианки',
  rootExplanation:
    'Белые уклоняются от главного хода 2. Nf3. Выберите точную схему против 2. c3, 2. Nc3, 2. d4, 2. Bc4, 2. f4, 2. b4 или 2. b3.',
  branches: BRANCH_SPECS,
});

export const SICILIAN_ANTI_ROOT_FEN = built.rootFen;
export const SICILIAN_ANTI_ROOT_ID = built.rootId;
export const SICILIAN_ANTI_BRANCHES = built.branches;
export const SICILIAN_ANTI_NODES = built.graph;
export const SICILIAN_ANTI_COLD_START_MAP = built.coldStartMap;
export const SICILIAN_ANTI_ALL_DECISION_IDS = built.allDecisionIds;
export const SICILIAN_ANTI_BRANCH_DECISION_IDS = built.branchDecisionIds;

export const SICILIAN_ANTI_PLANS: Record<string, MiddlegamePlan> = {
  'sicilian-anti-alapin': makePlan({
    branchId: 'sicilian-anti-alapin',
    structureName: 'Изолированная ферзевая пешка белых на d4',
    keyBreak: '...e5 / ...b5 и давление по линии d',
    whitePlan: [
      'Белые пытаются использовать активность фигур и перевести ладьи на c1 и e1 для атаки на королевском фланге.',
    ],
    blackCounterplay:
      'Блокируем пешку d4 конём на d5 или слоном, меняем лёгкие фигуры и переходим в выгодный эндшпиль против изолятора d4.',
    planArrows: [
      { orig: 'e7', dest: 'e6', brush: 'green' },
      { orig: 'a8', dest: 'd8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd4', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какая главная пешечная слабость возникает у белых после размена на d4 и e5?',
        options: [
          {
            label: 'Отсталая пешка на c2',
            explanation: 'Пешка c уже была разменяна на d4.',
          },
          {
            label: 'Изолированная пешка на d4',
            explanation: 'Верно! Линии c и e открыты, поэтому пешка d4 остаётся без пешечной поддержки.',
          },
          {
            label: 'Сдвоенные пешки на линии f',
            explanation: 'Сдвоенных пешек на королевском фланге у белых нет.',
          },
        ],
        correctIndex: 1,
      },
      {
        question: 'Что выгодно делать чёрным в миттельшпиле против изолированной пешки d4?',
        options: [
          {
            label: 'Менять лёгкие фигуры и переводить ладьи на линии d и c',
            explanation: 'Точно! Чем меньше фигур на доске, тем труднее белым защищать слабую пешку d4.',
          },
          {
            label: 'Двигать пешку g7–g5 без рокировки',
            explanation: 'Раннее ослабление королевского фланга только даст белым нужную им атаку.',
          },
          {
            label: 'Отдавать чернопольного слона за коня b1',
            explanation: 'Чернопольный слон важен для контроля блокадного поля d5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какое ключевое поле перед пешкой d4 должны контролировать чёрные?',
        options: [
          {
            label: 'Поле e5, чтобы перевести туда коня',
            explanation: 'Конь на e5 не мешает пешке d4 двигаться вперёд, а сам рискует попасть под темповый удар.',
          },
          {
            label: 'Поле c5, чтобы ограничить слона белых',
            explanation: 'Главный объект игры — именно изолятор d4, который нужно остановить на поле d5.',
          },
          {
            label: 'Поле d5',
            explanation: 'Верно! Фигура на d5 намертво блокирует изолятор и парализует активность белых.',
          },
        ],
        correctIndex: 2,
      },
    ],
  }),
  'sicilian-anti-smith-morra': makePlan({
    branchId: 'sicilian-anti-smith-morra',
    structureName: 'Классическая защита с лишней пешкой',
    keyBreak: '...Be6, ...Rc8 и размен активных фигур',
    whitePlan: [
      'Белые ищут тактику по линиям d и c, стремясь к прорыву Nd5 или f4–f5.',
    ],
    blackCounterplay:
      'Уводим ферзя с линии d, ставим слона на e6 и ладью на c8, меняя атакующие фигуры с сохранением лишней пешки.',
    planArrows: [
      { orig: 'c8', dest: 'e6', brush: 'green' },
      { orig: 'a8', dest: 'c8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'e5', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Зачем чёрные играют ...e6–e5 в ответ на Rd1 в гамбите Смит-Морра?',
        options: [
          {
            label: 'Чтобы перекрыть центр и исключить прорыв e4–e5 со вскрытием линии d',
            explanation: 'Верно! Закрытый центр полностью лишает белых тактических ударов.',
          },
          {
            label: 'Чтобы сразу пожертвовать пешку обратно',
            explanation: 'Наоборот, ...e5 надёжно закрепляет лишний материал.',
          },
          {
            label: 'Чтобы подготовить выпад ...Bb4 с давлением на коня c3',
            explanation: 'Слон уже развит на e7 и надёжно защищает королевский фланг.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какой главный стратегический план чёрных после рокировки в Смит-Морра?',
        options: [
          {
            label: 'Атаковать на королевском фланге ходами ...g5 и ...h5',
            explanation: 'При лишней пешке в центре фланговые броски короля только создают мишень.',
          },
          {
            label: 'Занять линию c ладьёй (...Rc8), вывести слона на e6 и стремиться к разменам',
            explanation: 'Верно! Упрощения переводят партию в выигранный эндшпиль с лишней пешкой.',
          },
          {
            label: 'Перевести ферзя на f6 с атакой на пешку f2 и коня f3',
            explanation: 'На f6 ферзь попадает под темп слона g5 или коня d5 — надёжнее играть через линию «c».',
          },
        ],
        correctIndex: 1,
      },
      {
        question: 'На какую вертикаль чёрные обычно выводят ладью с a8 для контригры?',
        options: [
          {
            label: 'На линию a',
            explanation: 'Линия a закрыта, она не даёт активной игры.',
          },
          {
            label: 'На линию b',
            explanation: 'Поле b8 не создаёт давления на лагерь белых.',
          },
          {
            label: 'На полуоткрытую линию c',
            explanation: 'Точно! Ладья на c8 борется за важную открытую линию c и прикрывает коня c6.',
          },
        ],
        correctIndex: 2,
      },
    ],
  }),
  'sicilian-anti-closed': makePlan({
    branchId: 'sicilian-anti-closed',
    structureName: 'Схема Ботвинника (пешки c5, d6, e6)',
    keyBreak: '...b5–b4 и ...f5',
    whitePlan: [
      'Белые атакуют на королевском фланге ходами f4–f5, Bh6 и Qh4.',
    ],
    blackCounterplay:
      'Толкаем пешки на ферзевом фланге ...Rb8, ...b5–b4, вскрывая линию b и прогоняя коня c3 от защиты e4.',
    planArrows: [
      { orig: 'b7', dest: 'b5', brush: 'green' },
      { orig: 'b5', dest: 'b4', brush: 'green' },
    ],
    planHighlights: [{ square: 'd4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Где проходит главное наступление чёрных в Закрытой сицилианской?',
        options: [
          {
            label: 'На ферзевом фланге (прорыв ...b5–b4)',
            explanation: 'Верно! При поддержке слона g7 и ладьи b8 наступление ...b5–b4 идёт очень быстро.',
          },
          {
            label: 'На королевском фланге (ходы ...g5 и ...h5)',
            explanation: 'Там атакуют белые, а чёрным нужно контратаковать на другом фланге.',
          },
          {
            label: 'В центре ходом ...e5 на 11-м ходу',
            explanation: 'Поле d4 занято конём, а пешка e6 контролирует f5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему чёрные ставят второго коня именно на e7, а не на f6?',
        options: [
          {
            label: 'Чтобы не перекрывать слона g7 и держать под контролем поле f5',
            explanation: 'Точно! Конь на e7 также не попадает под тычок e4–e5.',
          },
          {
            label: 'Чтобы перевести коня через g6 на h4 для атаки короля',
            explanation: 'Конь с e7 идёт на c6 или f5, а на королевском фланге атакуют белые.',
          },
          {
            label: 'Чтобы защитить пешку c5 от выпада Na4',
            explanation: 'Конь e7 не защищает c5 — его главная задача в сохранении диагонали слона g7 и контроле f5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую фигуру белых атакует прорыв ...b5–b4?',
        options: [
          {
            label: 'Слона на g2',
            explanation: 'Слон g2 далеко на королевском фланге.',
          },
          {
            label: 'Коня на c3, который защищает пешку e4 и поле d5',
            explanation: 'Верно! Оттеснение коня c3 ослабляет контроль белых над центром.',
          },
          {
            label: 'Ладью на h1',
            explanation: 'Ладья h1 уже ушла на f1 после рокировки.',
          },
        ],
        correctIndex: 1,
      },
    ],
  }),
  'sicilian-anti-grand-prix': makePlan({
    branchId: 'sicilian-anti-grand-prix',
    structureName: 'Асимметричная структура после 8. Nxd4 cxd4',
    keyBreak: '...d5 и давление по полуоткрытой линии c',
    whitePlan: [
      'Белые пытаются перегруппировать коня на g3, поставить Qe1–h4 и создать атаку на короля.',
    ],
    blackCounterplay:
      'Быстро завершаем развитие (...Ne7, ...O-O) и проводим подрыв ...d5 или ...b5–b4, вскрывая центр против неразвитого ферзевого фланга белых.',
    planArrows: [
      { orig: 'g8', dest: 'e7', brush: 'green' },
      { orig: 'd6', dest: 'd5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c2', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Какой центральный прорыв позволяет чёрным вскрыть игру против атаки Гран-При?',
        options: [
          {
            label: 'Подрыв ...d6–d5 после завершения развития',
            explanation: 'Верно! Центр вскрывается, а слон g7 и ладья на c8/d8 становятся грозной силой.',
          },
          {
            label: 'Ход ...f7–f5 без рокировки',
            explanation: 'Открытие диагоналей вокруг собственного короля только на руку белым.',
          },
          {
            label: 'Размен слона g7 на коня e2',
            explanation: 'Слон g7 — главная гордость позиции чёрных.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую пользу приносит чёрным взятие 8... cxd4?',
        options: [
          {
            label: 'Изолирует собственную пешку d6',
            explanation: 'Наоборот, пешка d6 легко поддерживается прорывом ...d5.',
          },
          {
            label: 'Открывает линию c для ладьи и отнимает у белых поле e3 для коня',
            explanation: 'Точно! Линия c и давление на пешку c2 создают постоянные проблемы белым.',
          },
          {
            label: 'Позволяет белым сразу захватить поле d5 конём',
            explanation: 'Белые не могут удобно занять d5, а вот линия «c» сразу даёт чёрным активную контригру.',
          },
        ],
        correctIndex: 1,
      },
      {
        question: 'Куда лучше всего поставить королевского коня чёрных на 11-м ходу?',
        options: [
          {
            label: 'На h6',
            explanation: 'На краю доски конь стоит пассивно и попадает под удар Bxh6.',
          },
          {
            label: 'На e7, чтобы не мешать слону g7 и подготовить рокировку',
            explanation: 'Верно! С поля e7 конь контролирует f5 и d5.',
          },
          {
            label: 'На f6, чтобы при первой возможности разменять его на d5',
            explanation: 'На f6 конь перекрывает слона g7 и попадает под тычок e4–e5.',
          },
        ],
        correctIndex: 1,
      },
    ],
  }),
  'sicilian-anti-bowdler': makePlan({
    branchId: 'sicilian-anti-bowdler',
    structureName: 'Симметричный центр с открытой линией e',
    keyBreak: '...c4 или ...b5 и давление по линии e',
    whitePlan: [
      'Белые пытаются удержать блокаду на поле d4 и разменять чернопольных слонов на e7.',
    ],
    blackCounterplay:
      'Захватываем пространство на ферзевом фланге (...b5–b4 или ...c4, запирая слона a2), ставим ладью на e8 и наступаем.',
    planArrows: [
      { orig: 'c5', dest: 'c4', brush: 'green' },
      { orig: 'b7', dest: 'b5', brush: 'blue' },
    ],
    planHighlights: [{ square: 'a2', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какой ход пешкой полностью выключает белого слона на a2?',
        options: [
          {
            label: 'Ход ...c5–c4 (при поддержке ...b5)',
            explanation: 'Верно! Пешка c4 запирает диагональ a2–g8 и захватывает пространство на ферзевом фланге.',
          },
          {
            label: 'Ход ...d5xc4 сразу без подготовки',
            explanation: 'Пешка d5 держит центр; двигать нужно пешку c5.',
          },
          {
            label: 'Ход ...f7–f6',
            explanation: 'Это ослабит королевский фланг и диагональ слона a2.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какую линию занимают ладьи чёрных после рокировки в Атаке Боулера?',
        options: [
          {
            label: 'Открытую линию e и полуоткрытую линию c',
            explanation: 'Точно! На линии e ладья давит на центр, а на c8 поддерживает ...c4.',
          },
          {
            label: 'Только линию h',
            explanation: 'Линия h закрыта.',
          },
          {
            label: 'Линию g',
            explanation: 'Король стоит на g8, линия g закрыта.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему 2. Bc4 считается неточностью против сицилианской защиты?',
        options: [
          {
            label: 'Слон на c4 упирается в пешку e6 и попадает под темповый удар ...d5',
            explanation: 'Верно! Белые теряют время на отступление слона на b3 или a2.',
          },
          {
            label: 'Слон на c4 лишает белых возможности сыграть d2–d4 в один приём',
            explanation: 'Проблема не в ходе d2–d4, а в том, что слон на c4 становится мишенью для ...e6 и ...d5.',
          },
          {
            label: 'Чёрные сразу захватывают инициативу на королевском фланге ходом ...f5',
            explanation: 'Контригра чёрных строится в центре (...e6 и ...d5) и на ферзевом фланге, а не ходом ...f5.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-anti-f4': makePlan({
    branchId: 'sicilian-anti-f4',
    structureName: 'Эндшпиль с преимуществом в развитии',
    keyBreak: '...Nb4 / ...Nd4 и давление по линии d',
    whitePlan: [
      'Белые пытаются развить ферзевый фланг (Be3, Nbc3) и нейтрализовать линию d.',
    ],
    blackCounterplay:
      'Используем ослабленную структуру белых: вторгаемся конём на d4 или b4, ставим слона на c5 или b4 и давим по линии d.',
    planArrows: [
      { orig: 'c6', dest: 'd4', brush: 'green' },
      { orig: 'd8', dest: 'd3', brush: 'blue' },
    ],
    planHighlights: [{ square: 'd4', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'Какой главный позиционный дефект остаётся в лагере белых после 2. f4?',
        options: [
          {
            label: 'Ослабление диагонали e1–h4 и белых полей (особенно e4 и d4)',
            explanation: 'Верно! У белых нет пешки на f2, поэтому контроль над центральными полями ослаблен.',
          },
          {
            label: 'Сдвоенные пешки на линии a',
            explanation: 'На линии a структура не нарушена.',
          },
          {
            label: 'Закрытый чернопольный слон на c1 без перспектив развития',
            explanation: 'Слон c1 легко выходит на e3 или b2; главная проблема — именно ослабленные белые поля.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Почему длинная рокировка 10... O-O-O так сильна в этом эндшпиле?',
        options: [
          {
            label: 'Ладья с темпом занимает открытую линию d, а король защищает ферзевый фланг',
            explanation: 'Точно! Это соединяет ладьи и создаёт немедленные угрозы по линии d.',
          },
          {
            label: 'Чтобы сразу двинуть пешку a7–a5–a4',
            explanation: 'В эндшпиле важнее активность фигур по линии d.',
          },
          {
            label: 'Чтобы разменять все ладьи на d1',
            explanation: 'Напротив, чёрные стремятся к активному доминированию.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Куда стремится конь с поля c6 в эндшпиле?',
        options: [
          {
            label: 'На край доски (a5)',
            explanation: 'На a5 конь стоит без дела.',
          },
          {
            label: 'На центральные поля d4 или b4 (с угрозой Nc2)',
            explanation: 'Верно! С поля d4 конь доминирует в центре доски.',
          },
          {
            label: 'На d8 обратно',
            explanation: 'Отступать назад нет необходимости.',
          },
        ],
        correctIndex: 1,
      },
    ],
  }),
  'sicilian-anti-wing': makePlan({
    branchId: 'sicilian-anti-wing',
    structureName: 'Лишняя пешка против активности белых на ферзевом фланге',
    keyBreak: '...Bg4 / ...Rad8 и консолидация',
    whitePlan: [
      'Белые пытаются развить инициативу по линиям a и b за счёт жертвы пешки.',
    ],
    blackCounterplay:
      'Завершаем развитие (...Be6/g4, ...Rad8), вымениваем активного коня b5 и реализуем лишнюю пешку.',
    planArrows: [
      { orig: 'c8', dest: 'e6', brush: 'green' },
      { orig: 'a8', dest: 'd8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'c7', brush: 'yellow' }],
    planQuizzes: [
      {
        question: 'От какой тактической угрозы защищает ход 9... Na6?',
        options: [
          {
            label: 'От вилки 10. Nc7 на ферзя d5 и ладью a8',
            explanation: 'Верно! После 9... Na6 поле c7 надёжно защищено.',
          },
          {
            label: 'От мата на h7',
            explanation: 'Угрозы мата на h7 в этой позиции нет.',
          },
          {
            label: 'От потери пешки e5',
            explanation: 'Пешка e5 защищена ферзём d5.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'Какая стратегия приносит победу чёрным после 10... O-O?',
        options: [
          {
            label: 'Жертва ферзя на d2 ради атаки',
            explanation: 'При лишней пешке жертвовать материал не нужно.',
          },
          {
            label: 'Спокойное завершение развития (...Be6, ...Rad8) и размен активных фигур',
            explanation: 'Верно! Размены гасят компенсацию белых и подчеркивают лишнюю пешку.',
          },
          {
            label: 'Немедленный прорыв ...g7–g5',
            explanation: 'Ослабление короля даст белым ненужные шансы.',
          },
        ],
        correctIndex: 1,
      },
      {
        question: 'Почему на 3. a3 чёрные отвечают 3... d5 вместо 3... bxa3?',
        options: [
          {
            label: '3... d5 перехватывает центр и мешает белым быстро развить атаку',
            explanation: 'Точно! Контрудар в центре — лучшее лекарство против фланговых гамбитов.',
          },
          {
            label: 'Чтобы сохранить пешку b4 и перевести её на b3 при поддержке ...a5',
            explanation: 'Продвижение ...b4–b3 слишком медленно и позволяет белым перехватить центр ходами d4 и c4.',
          },
          {
            label: 'Чтобы сразу уйти в длинную рокировку',
            explanation: 'В данном варианте чёрные делают короткую рокировку.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
  'sicilian-anti-snyder': makePlan({
    branchId: 'sicilian-anti-snyder',
    structureName: 'Закрытый центр с прорывом ...f5',
    keyBreak: '...f5–f4 и атака на короля',
    whitePlan: [
      'Белые пытаются организовать игру на ферзевом фланге (a4, Nc4) или прорваться в центре d3–d4.',
    ],
    blackCounterplay:
      'Запираем слона b2 барьером c5–d6–e5 и атакуем на королевском фланге ходами ...f5, ...Bg4, ...Qe8–h5.',
    planArrows: [
      { orig: 'f5', dest: 'f4', brush: 'green' },
      { orig: 'd8', dest: 'e8', brush: 'blue' },
    ],
    planHighlights: [{ square: 'b2', brush: 'red' }],
    planQuizzes: [
      {
        question: 'Какова главная цель хода 3... e5 против фианкетто белых (2. b3)?',
        options: [
          {
            label: 'Наглухо перекрыть диагональ a1–h8 белому слону b2',
            explanation: 'Верно! Слон b2 упирается в собственные пешки и надолго выпадает из игры.',
          },
          {
            label: 'Открыть линию для своего слона на f8',
            explanation: 'Напротив, слон f8 развивается на e7, уступая дорогу пешке f7–f5.',
          },
          {
            label: 'Выиграть пешку b3',
            explanation: 'Пешка b3 защищена.',
          },
        ],
        correctIndex: 0,
      },
      {
        question: 'На каком фланге чёрные организуют атаку после 10... f5?',
        options: [
          {
            label: 'На ферзевом фланге ходом ...b5',
            explanation: 'Ферзевый фланг заблокирован, а вот королевский открыт для ...f5–f4.',
          },
          {
            label: 'На королевском фланге (...f4, ...Qe8–h5, ...Bg4)',
            explanation: 'Точно! Преимущество двух слонов и полуоткрытая линия f дают мощную атаку.',
          },
          {
            label: 'В центре, готовя немедленный прорыв ...d6–d5',
            explanation: 'При пешках на c5 и e5 прорыв ...d5 ослабит центр — атаковать нужно именно по линии «f» ходом ...f5–f4.',
          },
        ],
        correctIndex: 1,
      },
      {
        question: 'Какое позиционное преимущество получают чёрные после 7. Bxc6+ Nxc6?',
        options: [
          {
            label: 'Преимущество двух слонов при гибкой структуре',
            explanation: 'Верно! Слон c8 и слон e7 работают гораздо активнее «замурованного» слона b2.',
          },
          {
            label: 'Мощный пешечный центр после немедленного ...d6–d5',
            explanation: 'Раннее ...d5 при закрытом характере позиции необязательно — главное оружие чёрных это два слона и атака ...f5.',
          },
          {
            label: 'Возможность перевести коня c6 на d4 через b5',
            explanation: 'Конь на c6 контролирует d4 и держит центр, тогда как стратегический козырь чёрных — пара слонов.',
          },
        ],
        correctIndex: 0,
      },
    ],
  }),
};

export const SICILIAN_ANTI_DECK: OpeningDeck = {
  id: 'sicilian-anti',
  familyId: 'sicilian-defense',
  title: 'Сицилианская: Анти-сицилианки',
  shortTitle: 'Анти-сицилианки',
  subtitle: '1. e4 c5 · против 2. c3, 2. Nc3, 2. d4, 2. Bc4, 2. f4',
  playerColor: 'black',
  ecoRange: 'B20–B25',
  description:
    'Полный репертуар за чёрных против всех уклонений белых от 2. Nf3: Алапин, Смит-Морра, Закрытая, Гран-При, Боулер, 2. f4, Фланговый гамбит и Снайдер.',
  rootId: SICILIAN_ANTI_ROOT_ID,
  rootFen: SICILIAN_ANTI_ROOT_FEN,
  rootMovesSan: ['e4', 'c5'],
  defenseGroups: SICILIAN_ANTI_DEFENSE_GROUPS,
  branches: SICILIAN_ANTI_BRANCHES,
  graph: SICILIAN_ANTI_NODES,
  coldStartMap: SICILIAN_ANTI_COLD_START_MAP,
  allDecisionIds: SICILIAN_ANTI_ALL_DECISION_IDS,
  branchDecisionIds: SICILIAN_ANTI_BRANCH_DECISION_IDS,
  middlegamePlans: SICILIAN_ANTI_PLANS,
};
