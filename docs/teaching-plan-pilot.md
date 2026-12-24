# Teaching plan pilot

This offline pilot combines author review with a model comparison. No Lesson, progress, visibility, audit or grade was changed. The baseline was the first five Lessons of a Russian Node.js Track, read with the Owner's author guide (contract `60dfb837dc70`), full Blocks and five end-of-Lesson `get_lesson_review_view` calls. All five `cold-narrow` v1 readings were unflagged, covering 46 Blocks in total. That historical profile omitted Code Notes and additional files. The author had already seen the answers. A new review must reopen the v2 reading, including all authored tabs and any notes visible before Run. The original snapshots cannot authorize a v2 packet.

## Decide what would count before looking at a score

The Track Audience knows basic JavaScript functions, arrays, objects, loops and modules. It explicitly excludes Node internals. Hold those priors fixed. The through line is an order report and a separate status request. First explain when the status handler **can** run. Later ask why the report itself might wait and which observation could tell us. Keep the change local to one cause. An independent task, such as interpreting a different service’s log, would remain optional.

For each comparison inspect the first necessary move, its source in the reading, the real object or quantity observed, and whether a plausible shortcut also succeeds. Record the earliest difference and a repair. The drafts below compare approaches at selected handoffs. They leave the rest of the Lessons open for revision. Block names and revision numbers identify the baseline without reproducing learner data.

The local dependency check ran on those five projections without grading. These are author-declared questions about what the material can support. In particular, a hypothetical example can be good teaching even if it supplies no measured result.

| Question put to the current reading                    | Diagnostic                          | What to inspect next                                                                         |
| ------------------------------------------------------ | ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Can a reader who calls functions also pass one?        | `missing_premise` at `pass`         | Check whether the assumed move was ever taught.                                              |
| Can we cite an observed file call in the pool program? | `unlocated` for `file-call`         | Keep the capacity model. Run an actual file comparison before making an observational claim. |
| Does the delay program measure activity?               | `unlocated` for `observed-activity` | Separate the example ratio from measured activity.                                           |
| Would seeing `ready` exclude a blocked main thread?    | `same_prediction`                   | Locate a callback during measured work.                                                      |
| Does the effect of a transfer list precede the send?   | `use_before_teaching` at `send`     | Decide whether discovery is attainable with the other new concepts in play.                  |

### 1 · Can the status handler start while a file is outstanding? (r23)

**Comparison design.** Use the same basic JavaScript priors and the same decision in both readings. Can a proposed status-handler start fit the surrounding JavaScript work while a file is still being read? Preserve the complete Russian `cold-narrow` v1 reading through `setup` inclusive. The private original contains all eleven projected Blocks in order, including the diagram, both programs, their explanations, the Quiz prompt, the recap and the closing question. The alternative changes only the text of `essence`. The title, opening problem, times, evidence and every other projected field stay fixed. Preserve the closed-dialog limits of this profile in both.

**Current teaching.** The opening asks about a status request at 8 ms. In `essence` the author assumes the reader can pass a function, compares `map` with `readFile` and explains the later callback. In `main-rule` the initiating call and download handler have both returned by 1 ms. In the contrasting case a calculation continues until 30 ms. The text explicitly explains the stack and why another ordinary callback on that thread cannot interrupt. The diagram distinguishes a ready result from a callback that can start. The second file read and the timer both illustrate that distinction. The recap moves the request to 35 ms, when a quick reply no longer distinguishes the cases.

**Complete replacement for `essence`.** Keep the download in view and work through a function call instead of starting from a familiar array method.

> Когда первый клиент просит отчёт, Node вызывает нашу функцию `download`. Такие функции, которые отвечают на запросы, называют обработчиками. У нас уже есть путь к файлу. В программе он хранится в переменной `path`. А самих данных пока нет.
>
> Ответ клиенту отправит другая наша функция, `sendReport`. Если написать `sendReport()`, мы вызовем её прямо сейчас. Но что ей отправлять, пока мы даже не начали читать файл?
>
> Посмотри, как поступает `download`. В строке `readFile(path, sendReport)` мы вызываем `readFile`. Ей мы передаём путь и саму функцию `sendReport`. После имени `sendReport` скобок нет. Мы оставляем Node функцию, которую он сможет вызвать позже. Такую функцию называют колбэком.
>
> `readFile` начинает чтение и возвращает управление в `download`. Если там есть следующая строка, JavaScript перейдёт к ней. А когда станет известно, чем закончилось чтение, Node сможет вызвать `sendReport` и передать ей данные или ошибку.

**Private comparison.** The two learner packets held the Audience, instructions and transfer question constant. The question moves a calculation between two points in the handling of a file request and asks what an observed start rules out. Neither reading works through that case. The private criterion called for explaining the timing constraint and distinguishing a possible start from a guaranteed one. The question-only control received neither reading.

**Observed result.** The model responses succeeded with the original and with the alternative. A model also solved the question without either reading. The answers therefore cannot tell us whether the explanation supplied the reasoning or whether a reader learned it. Isolation was unverified. This comparison establishes no advantage for either passage. Keep it separate from live [teaching review](agent-guide/references/teaching-review.md#test-the-vulnerable-inference) evidence.

**Author analysis.** Both readings distinguish the return of `readFile`, the end of the surrounding work and readiness of the file, and both explain why the current JavaScript must finish. The alternative demonstrates how passing a function differs from calling it and identifies where execution resumes. That difference remains a hypothesis about support for a reader unfamiliar with function arguments. A future comparison should target that specific move and check what can be inferred from the question alone before attributing success to the teaching.

### 2 · What is waiting for a place? (r24)

`threadpool` assigns the file and password work to the same pool. `predict` explicitly substitutes a fifth calculation. `pool-answer` gives a useful counterexample to inferring queue time from callback time. Preserve that reasoning. There is no file call to cite in `pool-demo` for a claim that the **run** demonstrates file delay.

> Отчёт готов. В файле записано одно число, 8. Запрос статуса по-прежнему может получить ответ из памяти. А для чтения отчёта Node поручает часть работы одному из фоновых потоков. Будем называть их вместе пулом. Каждый такой поток может выполнять только одно задание за раз.
>
> Представь, что мы оставили в пуле одно место. Его до отметки 40 мс занял расчёт для проверки пароля. На отметке 5 мс мы попросили прочитать файл. Даже чтобы начать первый шаг чтения, нужно то же место. Раньше 40 мс оно не освободится. Значит, файл прождёт как минимум 35 мс. Это пример на бумаге.
>
> А если тот же запрос придёт на отметке 45 мс? Расчёт уже закончился. Он больше не заставляет файл ждать. Но мы всё ещё не знаем, когда увидим число 8. Нужно прочитать данные, а потом дать JavaScript возможность вызвать нашу функцию.

For the author trial, compare a real file read with and without the password job. In a separate local process set `UV_THREADPOOL_SIZE=1` before startup and give `report.txt` exactly the character `8`. Change only `busy`. The program is test apparatus. Keep configuration, cryptography and timing APIs out of this first explanation.

```js
import { pbkdf2 } from "node:crypto";
import { readFile } from "node:fs";

const busy = true;
if (busy) {
  pbkdf2("demo", "salt", 200_000, 32, "sha256", (error) => {
    if (error) throw error;
  });
}
const start = performance.now();
readFile("report.txt", "utf8", (error, data) => {
  if (error) throw error;
  console.log(data, Math.round(performance.now() - start));
});
```

Local Node 26.15.0, three paired observations in milliseconds, idle then loaded, gave (1, 41), (1, 46), (1, 52). Each read returned 8. This measures time to the file callback, including service and delivery. It is consistent with contention. It cannot locate worker start or isolate queue time. Avoid a test threshold and avoid promising this setup in the Runner. See [Node's pool configuration](https://nodejs.org/api/cli.html#uv_threadpool_sizesize) and [file system threadpool usage](https://nodejs.org/api/fs.html#threadpool-usage).

### 3 · Which clock did we read? (r16)

`measure` logs maximum and p99. `elu` gives an illustrative ratio, with no measured activity to cite. Keep this distinction explicit. Split interpretation of a single interval from distribution summaries and activity accounting. The latter need their own worked examples if retained.

> Допустим, мы попросили Node проверять часы примерно раз в 10 мс. В журнале стоят отметки 10, 20 и 57 мс. Сколько прошло между последними двумя проверками? Вычти 20 из 57. Получится 37 мс. Мы рассчитывали на 10, поэтому лишних здесь примерно 27.
>
> Теперь представь, что в эти же 37 мс укладывается чтение отчёта. Можно ли записать в журнал «файл читался 37 мс»? Обе отметки оставила проверка часов. Для файла нужны свои отметки, хотя бы в момент запроса и при получении ответа.

The example distinguishes interval from excess over the intended step, even when both explanations predict a late check. Preserve the same question with the file removed. The interval stays computable. See [Node timers](https://nodejs.org/api/timers.html#settimeoutcallback-delay-args) and [performance measurement APIs](https://nodejs.org/api/perf_hooks.html).

### 4 · Can status run during the calculation? (r25)

`worker-name` explains a separate JavaScript thread. `demo` immediately asks about missing messages and the answer guard. Its synchronous `ready` line could appear before a long main-thread calculation too. That observation alone has the same prediction in both accounts. Give lifecycle and exactly-once completion their own later decision.

> Представь две записи одного заказа. В первой главный поток начал складывать суммы в 0 мс и закончил в 80 мс. Запрос статуса пришёл в 20 мс. До конца расчёта его обработчик в этом потоке начать работу не сможет.
>
> Во второй записи суммы до тех же 80 мс складывает другой поток. Его называют воркером. Главный поток уже передал ему задание и с 5-й мс свободен. Теперь ответить на запрос в 20 мс можно ещё до того, как придёт сумма.
>
> Что убедительнее, надпись «готов» перед началом расчёта или отметка об ответе в 35 мс, когда расчёт ещё шёл? Первая подходит для обоих случаев. Вторая исключает непрерывный расчёт в главном потоке с 0 до 80 мс.

These are hypothetical request times. The [local timing trial](#local-timing-trial) uses a timer callback as the separate work. It checks overlap directly. It does not measure HTTP response times. A valid next question is how the parent learns the sum. Only later introduce the possibility of no answer. See [Worker threads](https://nodejs.org/api/worker_threads.html).

### 5 · Can the original be sent again? (r12)

`transfer` asks for a prediction about the second argument. `transfer-list` explains its effect later. The order can support discovery if the reader can already interpret the result. Preserve the strong `transfer-trace` observation that a receiver edit leaves the sender's original value intact when copying. First make it possible to reason about two views of the same memory.

> Начнём без отправки. Для отчёта нам хватит одного байта памяти. В нём поместится наше число 8. Команда `new ArrayBuffer(1)` выделит этот байт. Назовём саму память `bytes`. А чтобы записать туда число, создадим с помощью `new Uint8Array(bytes)` массив `first`. Он даёт доступ к байтам по номерам. Нумерация начинается с нуля, поэтому здесь нам нужен только `first[0]`.
>
> Создадим ещё один способ заглянуть в то же место, `second`. Что прочитает `first`, если через `second` записать 9?

```js
const bytes = new ArrayBuffer(1);
const first = new Uint8Array(bytes);
first[0] = 8;
const second = new Uint8Array(bytes);
second[0] = 9;
console.log(first[0]);
```

> Получится 9. У нас два способа обратиться к одному байту. Теперь замени в строке с `second` слово `bytes` на `bytes.slice(0)`. Эта команда копирует все байты отчёта в другое место. Куда теперь попадает девятка?
>
> В копию. В исходном отчёте осталось 8. Длина обоих отчётов одинакова. Отличить копию от общей памяти нам помогла именно запись девятки.

Then reuse that observation with a real message. Separately teach that transferring the original detaches it. The local view example cannot establish message or transfer behavior. See [transferable objects in Node](https://nodejs.org/api/worker_threads.html#portpostmessagevalue-transferlist).

## Synthetic controls for the diagnostics

These timer passages are constructed controls. Neither represents the current Lesson. They exercise the checker's response to premises the author explicitly names. Keep the whole worked passage including the answer. A clean location report can coexist with a fully answered question.

### Compressed timer control

> Колбэк таймера выполняется после освобождения стека. Синхронный вызов не уступает управление циклу событий. Теперь замени только строку с таймером на `status()`. Какая строка появится первой и почему?

### Worked timer control

> Нужно сложить суммы двух заказов, 3 и 5 рублей. Пока мы считаем, покупатель хочет узнать, готов ли его заказ. Для начала заменим ответ покупателю одной строкой в журнале. Её печатает функция `status`.
>
> Если написать `status()`, JavaScript зайдёт в функцию прямо здесь. Напишем пока только имя, `status`. Так мы можем передать саму функцию другому коду. Скобок после её имени нет, поэтому мы её ещё не вызвали.
>
> Посмотри, кому мы её передаём. Node — это программа, которая выполняет наш JavaScript. У неё есть `setTimeout`. Мы просим Node вызвать нашу функцию позже. Ноль означает, что мы хотим ждать как можно меньше. Это не команда прервать подсчёт.

```js
function status() {
  console.log("status");
}
setTimeout(status, 0);
const total = 3 + 5;
console.log(total);
```

> После просьбы поставить таймер JavaScript переходит к сложению. Затем `console.log` печатает 8. А если время ожидания уже истекло, пока мы складывали числа? Даже тогда Node не вызовет `status` между сложением и печатью. Сначала закончится текущая работа. Потом в журнале появится `status`. Функцию, которую мы передаём другому коду для вызова, называют колбэком.
>
> Теперь замени только строку с таймером на `status()`. Какая строка появится первой и почему?
>
> Теперь сначала появится `status`. Мы сами вызвали функцию ещё до сложения. Если ты ожидал сначала 8, проверь, осталась ли в программе просьба отложить вызов.

### Check the boundary

The direct-call question is answered immediately in the same Block. The citation view includes that answer. Reject a cold check of this question. A `before` boundary would also remove the teaching in that Block. For a different decision, keep the timer and add a second direct call immediately after it. Ask which call printed each identical label and why. The author run produced `status`, `8`, `status`. These timer observations cannot demonstrate file I/O or measure response time.

## Matched controls and scope

| Challenge            | Weak case                                                                                                         | Matched change and diagnostic                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Hidden prerequisite  | A pending Prediction hides the Code Note, or the explanation follows the question.                                | Expose the same sentence before use. Verify its quote and order against the saved v2 reading.                                                |
| Irrelevant change    | A receiver writes to common memory or a copy. Both lengths still print 1.                                         | Read the original value after the write. The two outcomes are 9 and 8.                                                                       |
| Compressed reasoning | The synthetic passage names a stack without teaching why a later function cannot interrupt.                       | The worked control accounts for the next statement and separates passing from calling. A keyword match alone would miss this.                |
| Rote Quiz success    | Name a callback after being given that label. Both the label copier and an informed reader can select “callback”. | Ask which of two identical status lines comes from a direct call, with the timer still present. Repeating the word gives no order or reason. |
| Fresh domain         | Rounding up assumes a procedure beyond grouping parcels. Adding one sheet also works at seventeen.                | The worked `teaching-plan` entry crosses off labels. At sixteen the rules disagree. Check this exact example through author MCP.             |

Run `pnpm exec vp test run scripts/teaching-plan.test.ts` for local program contrasts and declared dependencies. With a dedicated `DATABASE_URL_TEST`, run `pnpm exec vp test run apps/web/test/isolation.test.ts -t "teaching plan follows|Lesson review language follows|Lesson review pages transitive|optional Board is revoked"` for the installed guide example, saved citations, same-Block answer exposure, Audience translations, distant premises, optional Board captions, freshness and Owner isolation. The tests exercise scripted controls. They cannot discover every omitted dependency, determine the meaning of explanations or predict which approach a learner will prefer.

## Local timing trial

Save this author experiment as `trace.mjs` and run `node trace.mjs` with `offload` set to false and then true. Compare the callback timestamp with the actual start and end of the same summation. The timer marks a second piece of work on the main thread. In the Worker run the start notification schedules the timer on the parent. Check the clocks and the actual overlap on every run. Delivery can itself be late.

Three local Node 26.15.0 pairs gave 200,000,000 each time. The 5 ms timer callback arrived after 72.6, 75.9 and 88.5 ms on the main-thread runs, after summation ended. With the Worker it arrived after 5.4, 5.3 and 5.3 ms, **inside** the measured summation each time. In the first pair the main loop's active fraction between scheduling and reporting was 1.00 and about 0.009 respectively. These observations exclude Worker startup, do not show CPU use and promise no particular delay. The later Lesson about activity could now compare these fractions with the individual timer readings.

```mjs
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { performance } from "node:perf_hooks";

const offload = true;
function compute() {
  const start = performance.now();
  const prices = [3, 5];
  let total = 0;
  for (let i = 0; i < 50_000_000; i++) total += prices[i % 2];
  return { origin: performance.timeOrigin, start, end: performance.now(), total };
}

if (!isMainThread) {
  parentPort.postMessage("start");
  parentPort.postMessage(compute());
} else {
  let job, called, queued, initial;
  function report() {
    if (!job || !called) return;
    if (job.origin !== performance.timeOrigin) throw new Error("Different clocks");
    const { utilization } = performance.eventLoopUtilization(initial);
    console.log(JSON.stringify({ queued, called, ...job, utilization }));
  }
  function queueStatus() {
    initial = performance.eventLoopUtilization();
    queued = performance.now();
    setTimeout(() => {
      called = performance.now();
      report();
    }, 5);
  }
  if (offload) {
    const worker = new Worker(new URL(import.meta.url));
    worker.on("message", (value) => {
      if (value === "start") return queueStatus();
      job = value;
      report();
    });
  } else {
    queueStatus();
    job = compute();
    report();
  }
}
```
