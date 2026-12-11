// Original field exercises for the two Public Tracks in the development lab.
export const tracks = [
  {
    language: "ru",
    slug: "lab-gorizontali",
    audience: "Для тех, кто умеет находить тропы на карте и впервые читает рельеф по горизонталям.",
    title: "Читаем рельеф по горизонталям",
    description: `На схеме прогулочного маршрута две тропы ведут на один холм. Определите по карте, сколько предстоит набрать и на какой тропе подъём круче.

- Найдите высоту между подписанными горизонталями
- Сравните крутизну двух склонов
- Рассчитайте суммарный набор высоты`,
    topics: [
      {
        slug: "ru-vysota",
        summary: "Горизонтали помогают определить высоту даже там, где нет подписи.",
        objectives: [
          "Найти на карте линию заданной высоты.",
          "Определить высоту неподписанной горизонтали.",
          "Посчитать набор высоты между двумя линиями.",
        ],
        title: "Высотные отметки",
        lesson: "Одна линия — одна высота",
        blocks: [
          {
            type: "theory",
            markdown:
              "Горизонталь соединяет точки одинаковой высоты. Сечение рельефа — разница высот между соседними горизонталями. Если сечение равно 10 м, то между линиями 120 и 140 м проходит линия 130 м.",
          },
          {
            type: "diagram",
            title: "Три пересечения тропы",
            source: 'flowchart LR\n A["120 м"] --> B["130 м"] --> C["140 м"]',
            caption:
              "На подъёме тропа пересекает три соседние горизонтали. От первого пересечения до последнего высота увеличивается на 20 м.",
          },
          {
            type: "quiz",
            id: "interval",
            questions: [
              {
                prompt:
                  "Тропа поднимается от линии 120 м на два сечения по 10 м. На какой высоте она окажется?",
                options: [{ text: "130 м" }, { text: "140 м" }, { text: "150 м" }],
                correctIndex: 1,
                explanation: "Два перехода между линиями дают 20 м набора.",
              },
            ],
          },
        ],
      },
      {
        slug: "ru-uklon",
        title: "Крутизна склона",
        lesson: "Две тропы на один холм",
        blocks: [
          {
            type: "theory",
            markdown:
              "Обе тропы поднимаются на 40 м. На плане первая проходит 200 м, вторая — 400 м. Средний уклон первой равен 40 / 200 = 20 %, второй — 10 %. При одном масштабе и сечении тесно расположенные горизонтали указывают на более крутой склон.",
          },
          {
            type: "exercise",
            kind: "explain",
            prompt:
              "Две прямые тропы пересекают по три горизонтали поперёк склона. На какой тропе средний уклон больше, если на плане одна вдвое короче другой?",
            solution:
              "На короткой. При одинаковом наборе высоты вдвое меньшее горизонтальное расстояние даёт вдвое больший средний уклон.",
          },
        ],
      },
      {
        slug: "ru-nabor",
        title: "Профиль маршрута",
        lesson: "Сложите только подъёмы",
        blocks: [
          {
            type: "theory",
            markdown:
              "Маршрут начинается на высоте 100 м, поднимается до 140 м, спускается до 120 м и заканчивается на 150 м. Перепад между стартом и финишем — 50 м. Но ноги прошли два подъёма, на 40 и на 30 м.",
          },
          {
            type: "exercise",
            kind: "predict",
            prompt: "Как изменится суммарный набор, если после финиша спуститься со 150 до 130 м?",
            solution: "Останется 70 м. Спуск изменяет высоту финиша, но не прибавляет подъём.",
          },
        ],
      },
    ],
  },
  {
    language: "en",
    slug: "lab-contours",
    audience:
      "For walkers who can follow a mapped trail and are learning to read elevation from contours.",
    title: "Read a landscape from its contour lines",
    description: `Two paths on a walking map reach the same ridge. Use contour lines to estimate the climb and decide which path has the gentler slope.

- Read an elevation from a contour interval
- Compare gradients on the same map
- Calculate total ascent along a route`,
    topics: [
      {
        slug: "en-elevation",
        summary: "Use the contour interval to read elevations between labels.",
        objectives: [
          "Find a contour at a given elevation.",
          "Determine the elevation of an unlabelled contour.",
          "Calculate the climb between two contours.",
        ],
        title: "Contour intervals",
        lesson: "Follow a line of equal elevation",
        blocks: [
          {
            type: "theory",
            markdown:
              "Every point on a contour has the same elevation. The contour interval measures the vertical step to the next line. On a map with a 10 m interval, the unlabelled contour between 120 m and 140 m lies at 130 m.",
          },
          {
            type: "diagram",
            title: "Three crossings on a climb",
            source: 'flowchart LR\n A["120 m"] --> B["130 m"] --> C["140 m"]',
            caption:
              "The path crosses three adjacent contours uphill. From the first crossing to the last it gains two intervals, or 20 metres.",
          },
          {
            type: "quiz",
            id: "interval",
            questions: [
              {
                prompt:
                  "A trail climbs two 10 m intervals from the 120 m line. Where does it finish?",
                options: [{ text: "130 m" }, { text: "140 m" }, { text: "150 m" }],
                correctIndex: 1,
                explanation: "Each gap adds 10 m, so two gaps add 20 m.",
              },
            ],
          },
        ],
      },
      {
        slug: "en-gradient",
        title: "Slope and spacing",
        lesson: "Compare two paths to the ridge",
        blocks: [
          {
            type: "theory",
            markdown:
              "Both paths gain 40 m. One covers 200 m horizontally and the other 400 m. Divide rise by horizontal distance to get average gradients of 20% and 10%. On the same map, closely spaced contours indicate a steeper slope.",
          },
          {
            type: "exercise",
            kind: "explain",
            prompt:
              "Two straight paths cross the same contours at right angles. One path is twice as long on the map. Which has the gentler average gradient?",
            solution:
              "The longer path spreads the same rise over twice the horizontal distance, halving the average gradient.",
          },
        ],
      },
      {
        slug: "en-ascent",
        title: "Route profiles",
        lesson: "Add the climbs along a route",
        blocks: [
          {
            type: "theory",
            markdown:
              "A route climbs from 100 m to 140 m, drops to 120 m and finishes at 150 m. It ends 50 m above its start. Total ascent counts each uphill leg, giving 40 m + 30 m = 70 m.",
          },
          {
            type: "exercise",
            kind: "predict",
            prompt:
              "Extend the route with a descent from 150 m to 130 m. What is the new total ascent?",
            solution:
              "Still 70 m. The final descent changes the endpoint elevation without adding a climb.",
          },
        ],
      },
    ],
  },
];
