import { Chess } from 'chess.js';
import { normalizeFen, toUci } from '../engine/openingGraph';
import type {
  BoardArrow,
  BoardHighlight,
  BookAlternative,
  ColdStartContext,
  CommonMistake,
  OpeningBranch,
  OpeningGraph,
} from '../types/opening';
import lichessStats from './lichessStats.json';

interface WhiteNodeAnnotation {
  conceptTitle: string;
  explanation: string;
  arrows: BoardArrow[];
  highlights?: BoardHighlight[];
  commonMistakes?: CommonMistake[];
}

interface BranchSpec {
  id: string;
  name: string;
  shortName: string;
  eco: string;
  replyGroup: OpeningBranch['replyGroup'];
  defaultShare: number;
  description: string;
  rootReplySan: string;
  canonicalMoves: string[];
  whiteAnnotations: Record<number, WhiteNodeAnnotation>;
  terminalAnnotation?: {
    conceptTitle: string;
    explanation: string;
    arrows: BoardArrow[];
    highlights?: BoardHighlight[];
  };
}

const BRANCH_SPECS: BranchSpec[] = [
  {
    id: 'qgd-exchange-main',
    name: 'Отказанный ферзевый гамбит — Разменный вариант (3... Nf6)',
    shortName: 'Разменный вариант (3... Nf6)',
    eco: 'D35',
    replyGroup: '2... e6',
    defaultShare: 26,
    description:
      'Фиксируем карлсбадскую структуру ходом cxd5, связываем коня f6 слоном на g5 и готовим гармоничное развитие Nge2 и O-O.',
    rootReplySan: 'e6',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7',
      'e3', 'c6', 'Bd3', 'Nbd7', 'Qc2', 'O-O', 'Nge2', 'Re8', 'O-O',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Давление на пункт d5',
        explanation:
          'Выводим коня позади пешки c4, чтобы сразу надавить на d5 и подготовить переход в разменную структуру.',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Фиксируем карлсбадскую структуру',
        explanation:
          'Разряжаем напряжение в центре до развития белопольного слона чёрных — впереди классическая атака меньшинства на ферзевом фланге.',
        arrows: [
          { orig: 'c4', dest: 'd5', brush: 'green' },
          { orig: 'e6', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      8: {
        conceptTitle: 'Связка коня f6 с ферзём',
        explanation:
          'Сначала связываем защитника d5 ходом Bg5; поспешное взятие на d5 отдаёт коня под ферзя чёрных.',
        arrows: [
          { orig: 'c1', dest: 'g5', brush: 'green' },
          { orig: 'g5', dest: 'd8', brush: 'yellow' },
          { orig: 'd8', dest: 'd5', brush: 'red' },
        ],
        highlights: [{ square: 'f6', brush: 'yellow' }],
        commonMistakes: [
          {
            moveSan: 'Nxd5',
            refutationSan: 'Qxd5',
            reason:
              'Ферзь чёрных по-прежнему защищает пункт d5 — сначала свяжите коня f6 ходом Bg5.',
          },
        ],
      },
      10: {
        conceptTitle: 'Укрепляем d4, открываем слона',
        explanation:
          'Закрепляем центр ходом e3 и открываем дорогу слону f1. После ...Be7 связка с ферзя снята — брать на d5 уже нельзя!',
        arrows: [
          { orig: 'e2', dest: 'e3', brush: 'green' },
          { orig: 'f1', dest: 'd3', brush: 'blue' },
          { orig: 'f6', dest: 'd5', brush: 'red' },
        ],
        highlights: [{ square: 'd4', brush: 'yellow' }],
        commonMistakes: [
          {
            moveSan: 'Nxd5',
            refutationSan: 'Nxd5',
            reason:
              'Классическая ловушка! После 5... Be7 конь f6 больше не связан с ферзём — вы просто теряете фигуру.',
          },
        ],
      },
      12: {
        conceptTitle: 'Прицел на h7 и поле e4',
        explanation:
          'Ставим слона на активную диагональ b1–h7, поддерживая будущий прорыв e4 или перегруппировку на королевском фланге.',
        arrows: [
          { orig: 'f1', dest: 'd3', brush: 'green' },
          { orig: 'd3', dest: 'h7', brush: 'yellow' },
        ],
        highlights: [{ square: 'h7', brush: 'yellow' }],
      },
      14: {
        conceptTitle: 'Батарея по диагонали b1–h7',
        explanation:
          'Ферзь встаёт за слоном на c2, беря под контроль пункт e4 и создавая угрозы королевскому флангу.',
        arrows: [
          { orig: 'd1', dest: 'c2', brush: 'green' },
          { orig: 'c2', dest: 'h7', brush: 'yellow' },
        ],
        highlights: [{ square: 'e4', brush: 'blue' }],
      },
      16: {
        conceptTitle: 'Сохраняем гибкость плана f3–e4',
        explanation:
          'Развиваем коня на e2 вместо f3, чтобы не перекрывать пешку f и оставить в запасе центральный прорыв f3 и e4.',
        arrows: [
          { orig: 'g1', dest: 'e2', brush: 'green' },
          { orig: 'f2', dest: 'f3', brush: 'blue' },
        ],
        highlights: [{ square: 'e2', brush: 'green' }],
      },
      18: {
        conceptTitle: 'Рокировка и завершение развития',
        explanation:
          'Уводим короля в безопасное укрытие — все фигуры белых готовы как к атаке меньшинства b4–b5, так и к игре в центре.',
        arrows: [
          { orig: 'e1', dest: 'g1', brush: 'green' },
          { orig: 'b2', dest: 'b4', brush: 'blue' },
        ],
        highlights: [{ square: 'g1', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Образцовая расстановка в Карлсбаде',
      explanation:
        'Белые получили идеальную структуру с Qc2, Bd3, Nge2 и O-O, сохранив выбор между планами b4–b5 и f3–e4.',
      arrows: [
        { orig: 'b2', dest: 'b4', brush: 'blue' },
        { orig: 'f2', dest: 'f3', brush: 'blue' },
      ],
      highlights: [{ square: 'c2', brush: 'green' }],
    },
  },
  {
    id: 'qgd-exchange-be7',
    name: 'Порядок ходов без Nf6 — Разменный вариант (3... Be7)',
    shortName: 'Разменный вариант (3... Be7)',
    eco: 'D35',
    replyGroup: '2... e6',
    defaultShare: 10,
    description:
      'Если чёрные откладывают ...Nf6, перестраиваемся на 5. Bf4 вместо зевка 5. Bg5?? и захватываем пространство ходом g4.',
    rootReplySan: 'e6',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'e6', 'Nc3', 'Be7', 'cxd5', 'exd5', 'Bf4', 'c6',
      'e3', 'Bf5', 'g4', 'Be6', 'Bd3', 'Nf6', 'h3', 'O-O', 'Nf3',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Давление на пункт d5',
        explanation:
          'Выводим коня позади пешки c4, чтобы сразу надавить на d5 и подготовить переход в разменную структуру.',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Размен до выхода коня на f6',
        explanation:
          'Фиксируем центр ходом cxd5, пока конь g8 ещё дома — это открывает выгодную расстановку со слоном на f4.',
        arrows: [
          { orig: 'c4', dest: 'd5', brush: 'green' },
          { orig: 'e6', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      8: {
        conceptTitle: 'Слон на f4, а не на g5!',
        explanation:
          'Коня на f6 нет, поэтому поле g5 простреливается слоном с e7! Занимаем диагональ h2–b8 ходом Bf4.',
        arrows: [
          { orig: 'c1', dest: 'f4', brush: 'green' },
          { orig: 'e7', dest: 'g5', brush: 'red' },
        ],
        highlights: [
          { square: 'f4', brush: 'green' },
          { square: 'g5', brush: 'red' },
        ],
        commonMistakes: [
          {
            moveSan: 'Bg5',
            refutationSan: 'Bxg5',
            reason:
              'Чёрные не играли ...Nf6, поэтому их слон с e7 прямо бьёт на g5! В этом порядке ходов нужно играть 5. Bf4.',
          },
        ],
      },
      10: {
        conceptTitle: 'Опора на d4 и выход слона',
        explanation:
          'Укрепляем центр ходом e3 и открываем слона f1, сохраняя давление слона f4 на пункт c7.',
        arrows: [
          { orig: 'e2', dest: 'e3', brush: 'green' },
          { orig: 'f1', dest: 'd3', brush: 'blue' },
        ],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
      12: {
        conceptTitle: 'Отбрасываем слона с темпом',
        explanation:
          'Атакуем активного слона f5 ходом g4, отвоёвывая пространство на королевском фланге до рокировки чёрных.',
        arrows: [
          { orig: 'g2', dest: 'g4', brush: 'green' },
          { orig: 'g4', dest: 'f5', brush: 'red' },
        ],
        highlights: [{ square: 'f5', brush: 'yellow' }],
      },
      14: {
        conceptTitle: 'Захват диагонали b1–h7',
        explanation:
          'Прогнав слона на e6, ставим Bd3 для контроля поля e4 и давления на будущую рокировку соперника.',
        arrows: [
          { orig: 'f1', dest: 'd3', brush: 'green' },
          { orig: 'd3', dest: 'h7', brush: 'yellow' },
        ],
        highlights: [{ square: 'e4', brush: 'yellow' }],
      },
      16: {
        conceptTitle: 'Защита от ...Bg4 и опора g4',
        explanation:
          'Ход h3 предотвращает неприятную связку ...Bg4 и надёжно подкрепляет выдвинутую пешку g4.',
        arrows: [
          { orig: 'h2', dest: 'h3', brush: 'green' },
          { orig: 'h3', dest: 'g4', brush: 'yellow' },
        ],
        highlights: [{ square: 'g4', brush: 'yellow' }],
      },
      18: {
        conceptTitle: 'Гармоничный вывод коня на f3',
        explanation:
          'Когда пешка g4 укреплена, а ...Bg4 исключено, конь спокойно занимает поле f3 с контролем e5 и d4.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'e5', brush: 'yellow' },
        ],
        highlights: [{ square: 'e5', brush: 'yellow' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Порядок ходов 3... Be7 освоен',
      explanation:
        'Вы обошли ловушку 5. Bg5?? и получили перевес в пространстве с Bf4, g4, Bd3 и Nf3.',
      arrows: [
        { orig: 'f4', dest: 'c7', brush: 'blue' },
        { orig: 'd3', dest: 'h7', brush: 'blue' },
      ],
      highlights: [{ square: 'f4', brush: 'green' }],
    },
  },
  {
    id: 'slav-mainline',
    name: 'Славянская защита — Основная линия (4... dxc4)',
    shortName: 'Славянская защита (4... dxc4)',
    eco: 'D17',
    replyGroup: '2... c6',
    defaultShare: 18,
    description:
      'Пресекаем ...b5 ходом 5. a4, спокойно отыгрываем пешку на c4 и захватываем центр через Qe2 и e4.',
    rootReplySan: 'c6',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5',
      'e3', 'e6', 'Bxc4', 'Bb4', 'O-O', 'O-O', 'Qe2', 'Nbd7', 'e4',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Контроль e5 и защита d4',
        explanation:
          'Сначала развиваем Nf3, пресекая контрудар ...e5 и сохраняя гибкость против славянского треугольника.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'e5', brush: 'yellow' },
        ],
        highlights: [{ square: 'e5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Нажим на d5 в темпе',
        explanation:
          'Выводим Nc3 с давлением на d5, приглашая ...dxc4, где белые готовы немедленно пресечь ...b5 ходом a4.',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      8: {
        conceptTitle: 'Останавливаем ...b5 ходом a4',
        explanation:
          'Не даём чёрным удержать лишнюю пешку c4! Медлительное 5. e3 позволяет чёрным закрепить её ходом ...b5.',
        arrows: [
          { orig: 'a2', dest: 'a4', brush: 'green' },
          { orig: 'b7', dest: 'b5', brush: 'red' },
        ],
        highlights: [{ square: 'b5', brush: 'red' }],
        commonMistakes: [
          {
            moveSan: 'e3',
            refutationSan: 'b5',
            reason:
              'Слишком медленно! Чёрные намертво закрепляют лишнюю пешку c4. Всегда сначала тормозите ...b5 ходом 5. a4.',
          },
        ],
      },
      10: {
        conceptTitle: 'Готовим отыгрыш пешки c4',
        explanation:
          'Укрепляем d4 ходом e3 и открываем белопольного слона для немедленного взятия на c4.',
        arrows: [
          { orig: 'e2', dest: 'e3', brush: 'green' },
          { orig: 'f1', dest: 'c4', brush: 'blue' },
        ],
        highlights: [{ square: 'c4', brush: 'yellow' }],
      },
      12: {
        conceptTitle: 'Восстанавливаем материальное равенство',
        explanation:
          'Отыгрываем пешку на c4 с активной позицией слона, присматриваясь к пункту f7 и прорыву e4.',
        arrows: [
          { orig: 'f1', dest: 'c4', brush: 'green' },
          { orig: 'c4', dest: 'f7', brush: 'yellow' },
        ],
        highlights: [{ square: 'c4', brush: 'green' }],
      },
      14: {
        conceptTitle: 'Снимаем связку и прячем короля',
        explanation:
          'Рокировка уводит короля из-под связки по диагонали a5–e1 перед центральным наступлением.',
        arrows: [
          { orig: 'e1', dest: 'g1', brush: 'green' },
          { orig: 'b4', dest: 'e1', brush: 'red' },
        ],
        highlights: [{ square: 'g1', brush: 'green' }],
      },
      16: {
        conceptTitle: 'Подготовка прорыва e4',
        explanation:
          'Ставим ферзя на e2, чтобы поддержать продвижение e4 и освободить поле d1 для ладьи.',
        arrows: [
          { orig: 'd1', dest: 'e2', brush: 'green' },
          { orig: 'e3', dest: 'e4', brush: 'blue' },
        ],
        highlights: [{ square: 'e4', brush: 'yellow' }],
      },
      18: {
        conceptTitle: 'Захват полного центра',
        explanation:
          'Прорываемся ходом e4 с темпом на слона f5, создавая мощную пешечную пару d4 + e4.',
        arrows: [
          { orig: 'e3', dest: 'e4', brush: 'green' },
          { orig: 'e4', dest: 'f5', brush: 'yellow' },
        ],
        highlights: [
          { square: 'd4', brush: 'green' },
          { square: 'e4', brush: 'green' },
        ],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Центральный прорыв в Славянской',
      explanation:
        'Белые пресекли ...b5 ходом 5. a4, отыграли пешку, рокировали и заняли центр ходом 10. e4.',
      arrows: [
        { orig: 'd4', dest: 'd5', brush: 'blue' },
        { orig: 'e4', dest: 'e5', brush: 'blue' },
      ],
      highlights: [{ square: 'e4', brush: 'green' }],
    },
  },
  {
    id: 'semi-slav-meran',
    name: 'Полуславянская защита — Меранская структура (4... e6)',
    shortName: 'Полуславянская защита (4... e6)',
    eco: 'D46',
    replyGroup: '2... c6',
    defaultShare: 11,
    description:
      'Строим прочную пирамиду e3–Bd3, вовремя отводим слона на d3 после ...b5 и наносим контрудар e4.',
    rootReplySan: 'c6',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7',
      'Bd3', 'dxc4', 'Bxc4', 'b5', 'Bd3', 'Bb7', 'O-O', 'a6', 'e4',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Контроль e5 и защита d4',
        explanation:
          'Сначала развиваем Nf3, пресекая контрудар ...e5 и сохраняя гибкость против славянского треугольника.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'e5', brush: 'yellow' },
        ],
        highlights: [{ square: 'e5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Нажим на d5 в темпе',
        explanation:
          'Выводим Nc3, ставя перед чёрными выбор между ...dxc4 (Славянская) и ...e6 (Полуславянская).',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      8: {
        conceptTitle: 'Надёжная пешечная пирамида',
        explanation:
          'Укрепляем центр ходом e3, готовя развитие слона на d3 без опасений связки ...Bg4.',
        arrows: [
          { orig: 'e2', dest: 'e3', brush: 'green' },
          { orig: 'f1', dest: 'd3', brush: 'blue' },
        ],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
      10: {
        conceptTitle: 'Слон на ударной позиции d3',
        explanation:
          'Ставим слона на d3, откуда он поддерживает прорыв e4 и нацеливается на пункт h7.',
        arrows: [
          { orig: 'f1', dest: 'd3', brush: 'green' },
          { orig: 'd3', dest: 'h7', brush: 'yellow' },
        ],
        highlights: [{ square: 'e4', brush: 'yellow' }],
      },
      12: {
        conceptTitle: 'Отыгрыш пешки без потери темпа',
        explanation:
          'Сразу забираем на c4: да, чёрные толкнут ...b5, но белые получат время для быстрого удара в центре.',
        arrows: [
          { orig: 'd3', dest: 'c4', brush: 'green' },
          { orig: 'b7', dest: 'b5', brush: 'red' },
        ],
        highlights: [{ square: 'c4', brush: 'green' }],
      },
      14: {
        conceptTitle: 'Спасаем слона на d3',
        explanation:
          'Ход ...b5 прямо нападает на слона c4! Отводим его на d3, сохраняя контроль над e4 — рокировка теряет фигуру.',
        arrows: [
          { orig: 'c4', dest: 'd3', brush: 'green' },
          { orig: 'b5', dest: 'c4', brush: 'red' },
        ],
        highlights: [{ square: 'c4', brush: 'red' }],
        commonMistakes: [
          {
            moveSan: 'O-O',
            refutationSan: 'bxc4',
            reason:
              'Нельзя игнорировать фланговый удар — ...b5 атакует слона на c4. Сначала отступите им на d3.',
          },
        ],
      },
      16: {
        conceptTitle: 'Рокировка перед вскрытием центра',
        explanation:
          'Уводим короля и соединяем ладьи, чтобы встретить фланговую экспансию чёрных мощным прорывом e4.',
        arrows: [
          { orig: 'e1', dest: 'g1', brush: 'green' },
          { orig: 'e3', dest: 'e4', brush: 'blue' },
        ],
        highlights: [{ square: 'g1', brush: 'green' }],
      },
      18: {
        conceptTitle: 'Центральный контрудар e4',
        explanation:
          'Толкаем e4, опережая подрыв ...c5 и навязывая острую игру в центре, пока чёрный король ещё не рокировал.',
        arrows: [
          { orig: 'e3', dest: 'e4', brush: 'green' },
          { orig: 'e4', dest: 'e5', brush: 'yellow' },
        ],
        highlights: [{ square: 'e4', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Меранский прорыв запущен',
      explanation:
        'Белые сохранили слона, рокировали и провели 10. e4, перехватывая инициативу в центре.',
      arrows: [
        { orig: 'e4', dest: 'e5', brush: 'blue' },
        { orig: 'd3', dest: 'h7', brush: 'blue' },
      ],
      highlights: [{ square: 'e4', brush: 'green' }],
    },
  },
  {
    id: 'qga-classical',
    name: 'Принятый ферзевый гамбит — Классическая линия (3... Nf6)',
    shortName: 'Принятый гамбит (3... Nf6)',
    eco: 'D27',
    replyGroup: '2... dxc4',
    defaultShare: 14,
    description:
      'Быстро отыгрываем c4, рокируем до вскрытия линии «d» и занимаем центральные магистрали ходами Qe2 и Rd1.',
    rootReplySan: 'dxc4',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5',
      'O-O', 'a6', 'Qe2', 'b5', 'Bb3', 'Bb7', 'Rd1', 'Nbd7', 'Nc3',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Пресекаем контрудар ...e5',
        explanation:
          'Развиваем коня на f3, отнимая поле e5; удержать пешку c4 чёрным без грубых уступок не удастся.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'e5', brush: 'yellow' },
        ],
        highlights: [{ square: 'e5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Открываем слона для взятия c4',
        explanation:
          'Ход e3 укрепляет d4 и открывает диагональ белопольному слону для спокойного возврата пешки.',
        arrows: [
          { orig: 'e2', dest: 'e3', brush: 'green' },
          { orig: 'f1', dest: 'c4', brush: 'blue' },
        ],
        highlights: [{ square: 'c4', brush: 'yellow' }],
      },
      8: {
        conceptTitle: 'Отыгрыш пешки с развитием',
        explanation:
          'Слон с темпом занимает диагональ a2–g8, создавая давление на пункты e6 и f7.',
        arrows: [
          { orig: 'f1', dest: 'c4', brush: 'green' },
          { orig: 'c4', dest: 'f7', brush: 'yellow' },
        ],
        highlights: [{ square: 'c4', brush: 'green' }],
      },
      10: {
        conceptTitle: 'Рокировка до вскрытия линии d',
        explanation:
          'Сначала уводим короля! Поспешный размен dxc5 открывает вертикаль d для ...Qxd1+, лишая белых рокировки.',
        arrows: [
          { orig: 'e1', dest: 'g1', brush: 'green' },
          { orig: 'd8', dest: 'd1', brush: 'red' },
        ],
        highlights: [{ square: 'd1', brush: 'red' }],
        commonMistakes: [
          {
            moveSan: 'dxc5',
            refutationSan: 'Qxd1+',
            reason:
              'Вскрытие линии d до рокировки позволяет чёрным разменять ферзей с шахом и лишить вас рокировки. Сначала O-O!',
          },
        ],
      },
      12: {
        conceptTitle: 'Освобождаем d1 для ладьи',
        explanation:
          'Ставим ферзя на e2, уступая линию d ладье и присматриваясь к профилактике против ...b5 или прорыву e4.',
        arrows: [
          { orig: 'd1', dest: 'e2', brush: 'green' },
          { orig: 'f1', dest: 'd1', brush: 'blue' },
        ],
        highlights: [{ square: 'd1', brush: 'blue' }],
      },
      14: {
        conceptTitle: 'Сохраняем диагональ a2–g8',
        explanation:
          'Отводим слона на b3, оставляя его нацеленным на королевский фланг и уводя от темповых нападений.',
        arrows: [
          { orig: 'c4', dest: 'b3', brush: 'green' },
          { orig: 'b3', dest: 'e6', brush: 'yellow' },
        ],
        highlights: [{ square: 'b3', brush: 'green' }],
      },
      16: {
        conceptTitle: 'Захват полуоткрытой линии d',
        explanation:
          'Ладья встаёт на d1 напротив чёрного ферзя, создавая неприятный рентген по центральной вертикали.',
        arrows: [
          { orig: 'f1', dest: 'd1', brush: 'green' },
          { orig: 'd1', dest: 'd8', brush: 'yellow' },
        ],
        highlights: [{ square: 'd8', brush: 'yellow' }],
      },
      18: {
        conceptTitle: 'Завершение гармонии фигур',
        explanation:
          'Выводим последнего коня на c3, усиливая контроль над d5 и готовя прорыв в центре.',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Гармоничная позиция в Принятом гамбите',
      explanation:
        'С O-O, Qe2, Bb3, Rd1 и Nc3 белые обладают перевесом в развитии и давлением по линии d.',
      arrows: [
        { orig: 'e3', dest: 'e4', brush: 'blue' },
        { orig: 'd4', dest: 'c5', brush: 'blue' },
      ],
      highlights: [{ square: 'd1', brush: 'green' }],
    },
  },
  {
    id: 'qga-greedy-b5',
    name: 'Принятый ферзевый гамбит — Наказание за жадность (3... b5?)',
    shortName: 'Принятый гамбит (3... b5?)',
    eco: 'D20',
    replyGroup: '2... dxc4',
    defaultShare: 7,
    description:
      'Мгновенно подрываем жадное 3... b5? ходом 4. a4, вскрываем ферзевый фланг и ловим ладью a8 двойным ударом Qf3.',
    rootReplySan: 'dxc4',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'dxc4', 'Nf3', 'b5', 'a4', 'c6', 'axb5', 'cxb5',
      'Nc3', 'Bd7', 'Ne5', 'e6', 'e3', 'Bb4', 'Qf3', 'Nf6', 'Qxa8',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Пресекаем контрудар ...e5',
        explanation:
          'Развиваем коня на f3; если чёрные решат жадно цепляться за c4 ходом ...b5, белые сразу разрушат их фланг.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'e5', brush: 'yellow' },
        ],
        highlights: [{ square: 'e5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Немедленный подрыв цепи b5',
        explanation:
          'Бьём в основание пешки b5 ходом 4. a4! Пассивное 4. e3 позволит чёрным намертво закрепиться ходом ...c6.',
        arrows: [
          { orig: 'a2', dest: 'a4', brush: 'green' },
          { orig: 'a4', dest: 'b5', brush: 'yellow' },
        ],
        highlights: [{ square: 'b5', brush: 'red' }],
        commonMistakes: [
          {
            moveSan: 'e3',
            refutationSan: 'c6',
            reason:
              'Слишком пассивно — чёрные укрепляют лишнюю пешку ходом ...c6. Сразу подрывайте цепь ходом 4. a4!',
          },
        ],
      },
      8: {
        conceptTitle: 'Вскрываем вертикаль «a»',
        explanation:
          'Размен на b5 открывает линию «a» для ладьи и оставляет пешку b5 беззащитной под ударами Nc3 и Qf3.',
        arrows: [
          { orig: 'a4', dest: 'b5', brush: 'green' },
          { orig: 'a1', dest: 'a8', brush: 'blue' },
        ],
        highlights: [{ square: 'b5', brush: 'yellow' }],
      },
      10: {
        conceptTitle: 'Атакуем b5 с темпом',
        explanation:
          'Выводим коня на c3 с прямым нападением на b5, вынуждая слона чёрных уйти на пассивную стоянку d7.',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'b5', brush: 'yellow' },
        ],
        highlights: [{ square: 'b5', brush: 'yellow' }],
      },
      12: {
        conceptTitle: 'Форпост e5 и дорога для Qf3',
        explanation:
          'Прыжок коня на e5 атакует слона d7 и освобождает поле f3 для решающего выпада ферзя по большой диагонали.',
        arrows: [
          { orig: 'f3', dest: 'e5', brush: 'green' },
          { orig: 'd1', dest: 'f3', brush: 'blue' },
        ],
        highlights: [{ square: 'a8', brush: 'red' }],
      },
      14: {
        conceptTitle: 'Открываем слона и готовим Qf3',
        explanation:
          'Ход e3 укрепляет d4 и открывает слона f1, подготавливая смертельную вилку Qf3 на a8 и f7.',
        arrows: [
          { orig: 'e2', dest: 'e3', brush: 'green' },
          { orig: 'd1', dest: 'f3', brush: 'blue' },
        ],
        highlights: [{ square: 'f3', brush: 'yellow' }],
      },
      16: {
        conceptTitle: 'Двойной удар на a8 и f7',
        explanation:
          'Ферзь врывается на f3 по открытой диагонали a8–h1: под боем одновременно ладья a8 и пункт f7.',
        arrows: [
          { orig: 'd1', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'a8', brush: 'red' },
          { orig: 'f3', dest: 'f7', brush: 'yellow' },
        ],
        highlights: [{ square: 'a8', brush: 'red' }],
      },
      18: {
        conceptTitle: 'Забираем угловую ладью',
        explanation:
          'Забираем беззащитную ладью на a8, превращая жадность чёрных на 3-м ходу в решающий материальный перевес.',
        arrows: [{ orig: 'f3', dest: 'a8', brush: 'green' }],
        highlights: [{ square: 'a8', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Жадное 3... b5? полностью опровергнуто',
      explanation:
        'Белые выиграли целую ладью на a8 — наглядный урок, почему в ферзевом гамбите нельзя удерживать c4 любой ценой.',
      arrows: [{ orig: 'a8', dest: 'b7', brush: 'blue' }],
      highlights: [{ square: 'a8', brush: 'green' }],
    },
  },
  {
    id: 'marshall-defense',
    name: 'Защита Маршалла — Захват центра (2... Nf6)',
    shortName: 'Защита Маршалла (2... Nf6)',
    eco: 'D06',
    replyGroup: '2... Nf6',
    defaultShare: 9,
    description:
      'Отвлекаем коня взятием cxd5, захватываем центр ходом e4 и цементируем перевес через f3 и Be3.',
    rootReplySan: 'Nf6',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'Nf6', 'cxd5', 'Nxd5', 'e4', 'Nf6', 'Nc3', 'e5',
      'Nf3', 'exd4', 'Qxd4', 'Qxd4', 'Nxd4', 'Bb4', 'f3', 'O-O', 'Be3',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Отвлекаем чёрного коня от центра',
        explanation:
          'Бьём на d5, вынуждая коня уйти с f6 на уязвимое поле d5 — это даёт белым бесплатный темп для захвата центра.',
        arrows: [
          { orig: 'c4', dest: 'd5', brush: 'green' },
          { orig: 'e2', dest: 'e4', brush: 'blue' },
        ],
        highlights: [{ square: 'd5', brush: 'yellow' }],
      },
      6: {
        conceptTitle: 'Захватываем центр с темпом',
        explanation:
          'Толкаем e4 с нападением на коня d5, выстраивая мощную центральную пару пешек d4 + e4.',
        arrows: [
          { orig: 'e2', dest: 'e4', brush: 'green' },
          { orig: 'e4', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [
          { square: 'd4', brush: 'green' },
          { square: 'e4', brush: 'green' },
        ],
      },
      8: {
        conceptTitle: 'Защита e4 и контроль d5',
        explanation:
          'Развиваем коня на c3 для надёжной защиты пешки e4 и контроля над центральным полем d5.',
        arrows: [
          { orig: 'b1', dest: 'c3', brush: 'green' },
          { orig: 'c3', dest: 'e4', brush: 'yellow' },
        ],
        highlights: [{ square: 'e4', brush: 'yellow' }],
      },
      10: {
        conceptTitle: 'Развитие Nf3 вместо размена',
        explanation:
          'Укрепляем d4 ходом Nf3 и сохраняем напряжение; преждевременное dxe5 ведёт к ...Qxd1+ с потерей рокировки.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'd8', dest: 'd1', brush: 'red' },
        ],
        highlights: [{ square: 'd1', brush: 'red' }],
        commonMistakes: [
          {
            moveSan: 'dxe5',
            refutationSan: 'Qxd1+',
            reason:
              'Преждевременный размен вскрывает вертикаль d для ферзя чёрных и нарушает позицию короля. Развивайте коня 6. Nf3.',
          },
        ],
      },
      12: {
        conceptTitle: 'Централизация ферзя на d4',
        explanation:
          'Бьём на d4 ферзём, сохраняя контроль над центром; если чёрные разменяют ферзей, в центр прыгнет конь.',
        arrows: [
          { orig: 'd1', dest: 'd4', brush: 'green' },
          { orig: 'f3', dest: 'd4', brush: 'blue' },
        ],
        highlights: [{ square: 'd4', brush: 'green' }],
      },
      14: {
        conceptTitle: 'Центральный форпост для коня',
        explanation:
          'Конь занимает идеальную стоянку в центре на d4, контролируя поля c6, b5 и f5.',
        arrows: [
          { orig: 'f3', dest: 'd4', brush: 'green' },
          { orig: 'd4', dest: 'c6', brush: 'yellow' },
        ],
        highlights: [{ square: 'd4', brush: 'green' }],
      },
      16: {
        conceptTitle: 'Цементируем пешку e4 ходом f3',
        explanation:
          'Защищаем e4 пешкой f3, полностью обесценивая связку ...Bb4 на коня c3.',
        arrows: [
          { orig: 'f2', dest: 'f3', brush: 'green' },
          { orig: 'f3', dest: 'e4', brush: 'yellow' },
        ],
        highlights: [{ square: 'e4', brush: 'green' }],
      },
      18: {
        conceptTitle: 'Укрепление центра слоном Be3',
        explanation:
          'Развиваем чернопольного слона на e3, прикрывая коня d4 и готовя длинную рокировку.',
        arrows: [
          { orig: 'c1', dest: 'e3', brush: 'green' },
          { orig: 'e3', dest: 'd4', brush: 'yellow' },
        ],
        highlights: [{ square: 'e3', brush: 'green' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Стойкий перевес в эндшпиле Маршалла',
      explanation:
        'У белых монолитный центр e4+f3, активный конь на d4 и лёгкий план с длинной рокировкой.',
      arrows: [
        { orig: 'e1', dest: 'c1', brush: 'blue' },
        { orig: 'f1', dest: 'c4', brush: 'blue' },
      ],
      highlights: [{ square: 'd4', brush: 'green' }],
    },
  },
  {
    id: 'albin-fianchetto',
    name: 'Контргамбит Альбина — Солидное фианкетто (2... e5)',
    shortName: 'Контргамбит Альбина (2... e5)',
    eco: 'D08',
    replyGroup: '2... e5',
    defaultShare: 5,
    description:
      'Принимаем жертву на e5, обходим ловушку Ласкера ходом 4. Nf3, фианкеттируем слона на g2 и атакуем d4 конём b3.',
    rootReplySan: 'e5',
    canonicalMoves: [
      'd4', 'd5', 'c4', 'e5', 'dxe5', 'd4', 'Nf3', 'Nc6', 'g3', 'Be6',
      'Nbd2', 'Qd7', 'Bg2', 'O-O-O', 'O-O', 'Bh3', 'Bxh3', 'Qxh3', 'Nb3',
    ],
    whiteAnnotations: {
      4: {
        conceptTitle: 'Принимаем центральную пешку',
        explanation:
          'Смело забираем на e5: клин чёрных на d4 выглядит грозно, но вскоре станет главной мишенью для фигур белых.',
        arrows: [
          { orig: 'd4', dest: 'e5', brush: 'green' },
          { orig: 'd5', dest: 'd4', brush: 'yellow' },
        ],
        highlights: [{ square: 'e5', brush: 'green' }],
      },
      6: {
        conceptTitle: 'Обходим ловушку Ласкера',
        explanation:
          'Сначала развиваем коня на f3! Поспешное 4. e3 наталкивается на 4... Bb4+ и знаменитую ловушку с ...dxe3.',
        arrows: [
          { orig: 'g1', dest: 'f3', brush: 'green' },
          { orig: 'f8', dest: 'b4', brush: 'red' },
        ],
        highlights: [{ square: 'b4', brush: 'red' }],
        commonMistakes: [
          {
            moveSan: 'e3',
            refutationSan: 'Bb4+',
            reason:
              'Прямое попадание в ловушку Ласкера (5. Bd2 dxe3!). Сначала спокойно развиваем коня ходом 4. Nf3.',
          },
        ],
      },
      8: {
        conceptTitle: 'Фианкетто против клина d4',
        explanation:
          'Готовим выход слона на g2, чтобы простреливать большую диагональ прямо в передовую пешку d4.',
        arrows: [
          { orig: 'g2', dest: 'g3', brush: 'green' },
          { orig: 'f1', dest: 'g2', brush: 'blue' },
        ],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
      10: {
        conceptTitle: 'Защита c4 и манёвр на b3',
        explanation:
          'Развиваем коня на d2 для защиты c4 и подготовки перевода на b3, откуда он атакует пешку d4.',
        arrows: [
          { orig: 'b1', dest: 'd2', brush: 'green' },
          { orig: 'd2', dest: 'b3', brush: 'blue' },
        ],
        highlights: [{ square: 'c4', brush: 'yellow' }],
      },
      12: {
        conceptTitle: 'Давление по большой диагонали',
        explanation:
          'Завершаем фианкетто: слон g2 прицеливается к d5/b7 и одновременно надёжно прикрывает королевский фланг.',
        arrows: [
          { orig: 'f1', dest: 'g2', brush: 'green' },
          { orig: 'g2', dest: 'd5', brush: 'yellow' },
        ],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
      14: {
        conceptTitle: 'Надёжная рокировка в крепость',
        explanation:
          'Прячем короля до выпада ...Bh3 — прочная пешечная структура гасит любые фланговые наскоки чёрных.',
        arrows: [
          { orig: 'e1', dest: 'g1', brush: 'green' },
          { orig: 'e6', dest: 'h3', brush: 'red' },
        ],
        highlights: [{ square: 'g1', brush: 'green' }],
      },
      16: {
        conceptTitle: 'Размен атакующего слона',
        explanation:
          'Спокойно меняемся на h3: одинокий ферзь чёрных на h3 не способен пробить защиту без поддержки других фигур.',
        arrows: [{ orig: 'g2', dest: 'h3', brush: 'green' }],
        highlights: [{ square: 'h3', brush: 'yellow' }],
      },
      18: {
        conceptTitle: 'Нападение на пешку d4 конём',
        explanation:
          'Переводим коня на b3 с прямой атакой пешки d4 — главный козырь чёрных превращается в хроническую слабость.',
        arrows: [
          { orig: 'd2', dest: 'b3', brush: 'green' },
          { orig: 'b3', dest: 'd4', brush: 'yellow' },
        ],
        highlights: [{ square: 'd4', brush: 'yellow' }],
      },
    },
    terminalAnnotation: {
      conceptTitle: 'Контргамбит Альбина обезврежен',
      explanation:
        'У белых лишняя здоровая пешка, безопасный король и прямой план атаки на d4 и ферзевый фланг (b4–b5).',
      arrows: [
        { orig: 'b3', dest: 'd4', brush: 'blue' },
        { orig: 'b2', dest: 'b4', brush: 'blue' },
      ],
      highlights: [{ square: 'd4', brush: 'yellow' }],
    },
  },
];

function getMoveMeta(fen: string, san: string): { san: string; uci: string } {
  const chess = new Chess(fen);
  const move = chess.move(san);
  return { san: move.san, uci: toUci(move) };
}

function getSyncedWeight(nodeId: string, san: string, fallback: number): number {
  const weights = lichessStats.nodeReplyWeights as Record<
    string,
    Record<string, number>
  >;
  return weights[nodeId]?.[san] ?? fallback;
}

function nodeIdAfter(moves: string[]): string {
  const chess = new Chess();
  for (const san of moves) {
    chess.move(san);
  }
  return normalizeFen(chess.fen());
}

const CURATED_BOOK_ALTERNATIVES: Record<string, BookAlternative[]> = {
  // Slav move 3 (after 1. d4 d5 2. c4 c6)
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6'])]: [
    {
      san: 'Nc3',
      note: '3. Nc3 — отличный книжный ход, который после 3... Nf6 4. Nf3 ведёт к той же позиции перестановкой. В нашем репертуаре начинаем с 3. Nf3, чтобы сразу отсечь острый контргамбит Винавера 3... e5.',
    },
  ],
  // QGD move 3 (after 1. d4 d5 2. c4 e6)
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6'])]: [
    {
      san: 'Nf3',
      note: '3. Nf3 — солидный книжный ход. Мы предпочитаем 3. Nc3, чтобы в разменном варианте сохранить гибкость для схемы с Nge2 и планом f3–e4.',
    },
  ],
  // QGA move 3 (after 1. d4 d5 2. c4 dxc4)
  [nodeIdAfter(['d4', 'd5', 'c4', 'dxc4'])]: [
    {
      san: 'e3',
      note: '3. e3 — классический книжный ход с быстрым отыгрышем пешки. Наш выбор 3. Nf3 сразу препятствует контрудару 3... e5.',
    },
    {
      san: 'e4',
      note: '3. e4 — агрессивный книжный ход с захватом центра. 3. Nf3 надёжнее и избегает форсированных осложнений после 3... e5 и 3... c5.',
    },
  ],
  // QGD Exchange move 7 (after 6... c6)
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7', 'e3', 'c6'])]: [
    {
      san: 'Qc2',
      note: '7. Qc2 — равноценная книжная перестановка (после 7... Nbd7 8. Bd3 позиция совпадает).',
    },
  ],
  // Slav Mainline move 6 (after 5... Bf5)
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5'])]: [
    {
      san: 'Ne5',
      note: '6. Ne5 — популярная главная ветка (атака Краузе). Наш выбор 6. e3 проще, надёжнее и быстрее заканчивает развитие.',
    },
  ],
  // Semi-Slav move 6 (after 5... Nbd7)
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7'])]: [
    {
      san: 'Qc2',
      note: '6. Qc2 — сильная книжная альтернатива. Ходом 6. Bd3 мы держим структуру проще и сразу готовы к рокировке.',
    },
  ],
  // QGA Classical move 6 (after 5... c5)
  [nodeIdAfter(['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5'])]: [
    {
      san: 'Qe2',
      note: '6. Qe2 — корректная перестановка ходов, если затем сразу рокировать.',
    },
  ],
  // Marshall Defense move 3 (after 1. d4 d5 2. c4 Nf6)
  [nodeIdAfter(['d4', 'd5', 'c4', 'Nf6'])]: [
    {
      san: 'Nc3',
      note: '3. Nc3 — спокойный развивающий ход, не ошибка. Но 3. cxd5 Nxd5 4. e4 гораздо острее: мы с темпом захватываем весь центр!',
    },
  ],
};

const CURATED_WHY_NOT_ALTERNATIVE: Record<string, string> = {
  // QGD Exchange move 3
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6'])]:
    'Почему не 3. Nf3? Раннее 3. Nc3 сразу давит на d5 и оставляет нам гибкую схему с Nge2 и прорывом f3–e4.',
  // QGD Exchange move 5
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5'])]:
    'Почему не 5. Nxd5? После 5... Qxd5 ферзь чёрных отыгрывает пешку с темпом — сначала нужна связка Bg5.',
  // QGD Exchange move 7
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7', 'e3', 'c6'])]:
    'Почему не 7. Nf3? Слон на d3 прицеливается к h7 и оставляет открытой возможность поставить коня на e2 ради плана f3–e4.',
  // QGD Exchange move 9
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7', 'e3', 'c6', 'Bd3', 'Nbd7', 'Qc2', 'O-O'])]:
    'Почему не 9. Nf3? Конь на e2 не перекрывает пешку f и сохраняет в запасе мощный центральный штурм f3 + e4.',
  // QGD 3... Be7 move 5
  [nodeIdAfter(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Be7', 'cxd5', 'exd5'])]:
    'Почему не 5. Bg5? В отличие от порядка с 3... Nf6, здесь слон e7 просто съест вашего слона на g5.',
  // Slav move 3
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6'])]:
    'Почему не 3. Nc3? Ход 3. Nf3 сразу отнимает поле e5 и не пускает острый контргамбит Винавера 3... e5.',
  // Slav Mainline move 5
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4'])]:
    'Почему не 5. e3? Без профилактического 5. a4 чёрные закрепят лишнюю пешку c4 ходом 5... b5.',
  // Slav Mainline move 6
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5'])]:
    'Почему не 6. Ne5? Атака Краузе ведёт к форсированной теории, а 6. e3 проще, надёжнее и сразу отыгрывает пешку.',
  // Semi-Slav move 6
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7'])]:
    'Почему не 6. Qc2? Ход 6. Bd3 быстрее приближает рокировку и сразу нацеливает слона на h7.',
  // Semi-Slav move 8
  [nodeIdAfter(['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7', 'Bd3', 'dxc4', 'Bxc4', 'b5'])]:
    'Почему не 8. O-O? Слон на c4 под боем пешки b5 — сначала нужно отвести его на d3.',
  // QGA move 3
  [nodeIdAfter(['d4', 'd5', 'c4', 'dxc4'])]:
    'Почему не 3. e3 или 3. e4? Ход 3. Nf3 — самый надёжный порядок, который сразу пресекает подрыв 3... e5.',
  // QGA Classical move 6
  [nodeIdAfter(['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5'])]:
    'Почему не 6. dxc5? Вскрытие линии d до рокировки позволяет чёрным разменять ферзей с шахом на d1.',
  // Marshall move 3
  [nodeIdAfter(['d4', 'd5', 'c4', 'Nf6'])]:
    'Почему не 3. Nc3? Взятие 3. cxd5 отвлекает коня на уязвимое поле d5 и даёт нам темп для захвата центра ходом 4. e4.',
  // Albin move 4
  [nodeIdAfter(['d4', 'd5', 'c4', 'e5', 'dxe5', 'd4'])]:
    'Почему не 4. e3? Это сразу попадает под связку 4... Bb4+ и знаменитую ловушку Ласкера с ...dxe3.',
};

function buildRepertoireGraph(): {
  rootId: string;
  rootFen: string;
  nodes: OpeningGraph;
  branches: OpeningBranch[];
  coldStartMap: Record<string, ColdStartContext>;
} {
  const nodes: OpeningGraph = {};
  const coldStartMap: Record<string, ColdStartContext> = {};

  const rootChess = new Chess();
  rootChess.move('d4');
  rootChess.move('d5');
  rootChess.move('c4');
  const rootFen = rootChess.fen();
  const rootId = normalizeFen(rootFen);

  nodes[rootId] = {
    id: rootId,
    fen: rootFen,
    moveNumber: 2,
    branchName: 'Ферзевый гамбит (1. d4 d5 2. c4)',
    turn: 'b',
    opponentReplies: [],
  };

  const branchShares = lichessStats.branchShares as Record<string, number>;

  for (const spec of BRANCH_SPECS) {
    const poolShare = branchShares[spec.id] ?? spec.defaultShare;
    const chess = new Chess();
    chess.move(spec.canonicalMoves[0]);
    chess.move(spec.canonicalMoves[1]);
    const c4Move = chess.move(spec.canonicalMoves[2]);
    let prevWhiteMove: [string, string] = [c4Move.from, c4Move.to];
    let preBlackFen = chess.fen();
    let lastBlackMove: { san: string; from: string; to: string } | null = null;

    for (let ply = 3; ply < spec.canonicalMoves.length; ply += 1) {
      const san = spec.canonicalMoves[ply];
      const currentFen = chess.fen();
      const currentId = normalizeFen(currentFen);
      const turn = chess.turn();
      const moveNumber = chess.moveNumber();

      if (turn === 'b') {
        preBlackFen = currentFen;
      }

      const moveRes = chess.move(san);
      const nextFen = chess.fen();
      const nextId = normalizeFen(nextFen);
      const uci = toUci(moveRes);

      if (turn === 'b') {
        lastBlackMove = {
          san: moveRes.san,
          from: moveRes.from,
          to: moveRes.to,
        };
        const existing = nodes[currentId];
        const weight = getSyncedWeight(currentId, moveRes.san, 1);

        if (!existing) {
          nodes[currentId] = {
            id: currentId,
            fen: currentFen,
            moveNumber,
            branchName: spec.name,
            turn: 'b',
            opponentReplies: [
              { san: moveRes.san, uci, weight, nextNodeId: nextId },
            ],
          };
        } else {
          const replies = existing.opponentReplies ?? [];
          if (!replies.some((r) => r.san === moveRes.san)) {
            replies.push({ san: moveRes.san, uci, weight, nextNodeId: nextId });
          }
          existing.opponentReplies = replies;
        }
      } else {
        prevWhiteMove = [moveRes.from, moveRes.to];
        const ann = spec.whiteAnnotations[ply];
        if (!nodes[currentId]) {
          nodes[currentId] = {
            id: currentId,
            fen: currentFen,
            moveNumber,
            branchName: spec.name,
            turn: 'w',
            expectedMove: { san: moveRes.san, uci },
            conceptTitle: ann?.conceptTitle,
            explanation: ann?.explanation,
            arrows: ann?.arrows,
            highlights: ann?.highlights,
            commonMistakes: ann?.commonMistakes,
            bookAlternatives: CURATED_BOOK_ALTERNATIVES[currentId],
            whyNotAlternative: CURATED_WHY_NOT_ALTERNATIVE[currentId],
            nextNodeId: nextId,
          };
        }

        if (!coldStartMap[currentId] && lastBlackMove) {
          const preBlackChess = new Chess(preBlackFen);
          const preHistory = new Chess();
          for (let j = 0; j < ply - 1; j += 1) {
            preHistory.move(spec.canonicalMoves[j]);
          }
          const lastWhite = preHistory.history({ verbose: true }).at(-1);
          const preLast: [string, string] = lastWhite
            ? [lastWhite.from, lastWhite.to]
            : prevWhiteMove;

          coldStartMap[currentId] = {
            nodeId: currentId,
            branchId: spec.id,
            branchName: spec.shortName,
            poolShare,
            moveNumber,
            preBlackFen: preBlackChess.fen(),
            preBlackLastMove: preLast,
            blackMoveSan: lastBlackMove.san,
            blackMoveFrom: lastBlackMove.from,
            blackMoveTo: lastBlackMove.to,
            targetFen: currentFen,
          };
        }
      }

      if (ply === spec.canonicalMoves.length - 1 && !nodes[nextId]) {
        nodes[nextId] = {
          id: nextId,
          fen: nextFen,
          moveNumber: chess.moveNumber(),
          branchName: spec.name,
          turn: chess.turn(),
          conceptTitle: spec.terminalAnnotation?.conceptTitle,
          explanation: spec.terminalAnnotation?.explanation,
          arrows: spec.terminalAnnotation?.arrows,
          highlights: spec.terminalAnnotation?.highlights,
        };
      }
    }
  }

  const rootReplies = nodes[rootId].opponentReplies ?? [];
  for (const reply of rootReplies) {
    const meta = getMoveMeta(rootFen, reply.san);
    reply.uci = meta.uci;
    reply.weight = getSyncedWeight(rootId, reply.san, reply.weight);
  }

  const branches: OpeningBranch[] = BRANCH_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    eco: spec.eco,
    replyGroup: spec.replyGroup,
    poolShare: branchShares[spec.id] ?? spec.defaultShare,
    description: spec.description,
    rootReplySan: spec.rootReplySan,
    canonicalMoves: spec.canonicalMoves,
  }));

  return {
    rootId,
    rootFen,
    nodes,
    branches,
    coldStartMap,
  };
}

const built = buildRepertoireGraph();

export const QG_ROOT_ID = built.rootId;
export const QG_ROOT_FEN = built.rootFen;
export const QG_NODES: OpeningGraph = built.nodes;
export const QG_BRANCHES: OpeningBranch[] = built.branches;
export const QG_COLD_START_MAP: Record<string, ColdStartContext> =
  built.coldStartMap;
export const QG_ALL_DECISION_IDS: string[] = Object.keys(built.coldStartMap);
export const QG_STATS_META = {
  syncedAt: lichessStats.syncedAt,
  source: lichessStats.source,
  ratingBand: lichessStats.ratingBand,
};
