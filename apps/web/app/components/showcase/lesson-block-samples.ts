const code = {
  sequential: `export async function loadDashboard(userId: string) {
  const user = await fetchUser(userId);
  const tracks = await fetchTracks(userId);
  const reviews = await fetchReviews(userId);
  return { user, tracks, reviews };
}
`,
  parallel: `export async function loadDashboard(userId: string) {
  const [user, tracks, reviews] = await Promise.all([
    fetchUser(userId),
    fetchTracks(userId),
    fetchReviews(userId),
  ]);
  return { user, tracks, reviews };
}
`,
  leak: `onMounted(() => {
  window.addEventListener("resize", onResize);
});
`,
  cleanup: `onMounted(() => {
  window.addEventListener("resize", onResize);
});
onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
});
`,
  queryBefore: `select id, title
from lessons
where topic_id = $1
order by created_at;
`,
  queryAfter: `select id, title
from lessons
where topic_id = $1
  and user_id = $2
order by position;
`,
  lifecycle: `stateDiagram-v2
  [*] --> setup
  setup --> mounted: mount
  mounted --> updated: state changed
  updated --> mounted: DOM patched
  mounted --> unmounted: unmount
`,
};

const ru = {
  diff: {
    pair: {
      beforeTitle: "Повестка собрания",
      before: "Обсудить предложение о ремонте фонтана.",
      afterTitle: "Протокол собрания",
      after: "Голосование по ремонту фонтана отложили до следующего заседания.",
      explanation:
        "В повестке есть вопрос, а в протоколе указано, что с ним произошло. Какой документ нужен, чтобы подтвердить перенос?",
    },
    refactor: {
      before: code.sequential,
      after: code.parallel,
      beforeTitle: "по очереди",
      afterTitle: "одновременно",
      explanation:
        "Три запроса не зависят друг от друга. Их можно запустить одновременно и дождаться всех трёх ответов с помощью `Promise.all`.",
    },
    listener: {
      before: code.leak,
      after: code.cleanup,
      explanation:
        "Обработчик на `window` переживает компонент. Если его не снять, каждое новое монтирование добавит ещё один.",
    },
    query: {
      before: code.queryBefore,
      after: code.queryAfter,
      explanation:
        "Запрос читает уроки одного владельца и сортирует их по позиции в теме, а не по дате создания.",
    },
    prose: {
      before: `Таймер не срабатывает раньше срока. Его колбэк попадает в очередь, когда задержка истекла, и ждёт, пока цикл событий дойдёт до фазы таймеров.
Задержка 0 мс означает «как можно скорее».
Микрозадачи выполняются после каждой задачи, до следующего таймера.`,
      after: `Таймер не срабатывает раньше срока. Его колбэк попадает в очередь, когда задержка истекла, и ждёт, пока цикл событий дойдёт до фазы таймеров.
Задержка 0 мс не равна нулю: Node.js поднимает её до 1 мс.
Микрозадачи выполняются после каждой задачи, до следующего таймера.`,
    },
  },
  diagram: {
    lifecycle: {
      title: "Жизненный цикл компонента Vue",
      description:
        "Компонент проходит setup, монтируется и в конце размонтируется. Пока он в DOM, каждое изменение состояния ведёт к onUpdated и возвращает его в смонтированное состояние.",
      source: code.lifecycle,
    },
    flow: {
      title: "Два входа, один слой данных",
      description:
        "Запрос агента идёт через MCP в forUser и дальше в PostgreSQL. Запрос из браузера идёт через API сессии и попадает в тот же forUser. Мимо forUser в базу не ходит никто.",
      source: `flowchart LR
  agent[Агент] --> mcp[MCP]
  browser[Браузер] --> session[API сессии]
  mcp --> scope["forUser(db, userId)"]
  session --> scope
  scope --> pg[(PostgreSQL)]
`,
    },
    loading: {
      title: "Фазы цикла событий",
      description:
        "Шесть фаз цикла событий Node.js по порядку: таймеры, отложенные колбэки, подготовка, опрос, check и колбэки закрытия.",
    },
    failed: {
      title: "Как коммит попадает на прод",
      description:
        "Коммит запускает сборку. Сборка публикует образ. Образ выкатывается сначала на стенд, потом на прод.",
    },
  },
};

const en: typeof ru = {
  diff: {
    pair: {
      beforeTitle: "Agenda",
      before: "Discuss the proposal to repair the fountain.",
      afterTitle: "Minutes",
      after: "The vote on repairs to the fountain was postponed until the next meeting.",
      explanation:
        "The agenda names the question. The minutes record what happened to it. Which document establishes the delay?",
    },
    refactor: {
      before: code.sequential,
      after: code.parallel,
      beforeTitle: "one by one",
      afterTitle: "all at once",
      explanation:
        "The three requests are independent. We start them together and use `Promise.all` to wait for all three responses.",
    },
    listener: {
      before: code.leak,
      after: code.cleanup,
      explanation:
        "A listener on `window` outlives the component. Without the cleanup, every new mount adds one more.",
    },
    query: {
      before: code.queryBefore,
      after: code.queryAfter,
      explanation:
        "The query reads the Lessons of one Owner and orders them by position in the Topic, not by creation date.",
    },
    prose: {
      before: `A timer never fires early. Its callback is queued once the delay has passed and waits until the event loop reaches the timers phase.
A delay of 0 ms means "as soon as possible".
Microtasks run after every task, before the next timer.`,
      after: `A timer never fires early. Its callback is queued once the delay has passed and waits until the event loop reaches the timers phase.
A delay of 0 ms is not zero: Node.js raises it to 1 ms.
Microtasks run after every task, before the next timer.`,
    },
  },
  diagram: {
    lifecycle: {
      title: "The lifecycle of a Vue component",
      description:
        "A component runs setup, mounts and is unmounted at the end. While it is in the DOM, every state change leads to onUpdated and back to the mounted state.",
      source: code.lifecycle,
    },
    flow: {
      title: "Two entrances, one data layer",
      description:
        "An agent's request goes through MCP into forUser and on to PostgreSQL. A browser request goes through the Session API and reaches the same forUser. Nothing gets to the database around forUser.",
      source: `flowchart LR
  agent[Agent] --> mcp[MCP]
  browser[Browser] --> session[Session API]
  mcp --> scope["forUser(db, userId)"]
  session --> scope
  scope --> pg[(PostgreSQL)]
`,
    },
    loading: {
      title: "Event loop phases",
      description:
        "The six phases of the Node.js event loop in order: timers, pending callbacks, prepare, poll, check and close callbacks.",
    },
    failed: {
      title: "How a commit reaches production",
      description:
        "A commit starts a build. The build publishes an image. The image is rolled out to staging first, then to production.",
    },
  },
};

export function useLessonBlockSamples() {
  const { locale } = useI18n();
  return computed(() => (locale.value === "ru" ? ru : en));
}
