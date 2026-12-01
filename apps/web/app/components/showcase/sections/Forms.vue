<script setup lang="ts">
const { push: notify } = useToast();
const text = ref("PostgreSQL");
const oneTimeCode = ref("204");
const noCode = ref("");
const empty = ref("");
const answer = ref(
  "A timer callback is queued as a task once its delay elapses. It runs only after the current task and all microtasks finish.",
);
const grade = ref("senior");
const none = ref<string>();
const grades = [
  { value: "middle", label: "Middle" },
  { value: "senior", label: "Senior" },
  { value: "staff", label: "Staff" },
];
const gradeCards = [
  {
    value: "middle",
    label: "Middle",
    hint: "Three to five years. Knows the stack, not yet its edges.",
  },
  {
    value: "senior",
    label: "Senior",
    hint: "Owns systems. Wants the internals and the trade-offs.",
  },
  { value: "staff", label: "Staff", hint: "Works across teams. Wants breadth and judgment." },
];
const languages = ["TypeScript", "Go", "Rust", "Python", "Kotlin", "Elixir", "C#"];
const language = ref("Go");
const noLanguage = ref<string>();
const agreed = ref(true);
const publicTrack = ref(true);
const goal = ref<string | null>("depth");
const stack = ref<string[]>(["TypeScript", "PostgreSQL"]);
const chips = ref(["TypeScript", "Vue", "PostgreSQL"]);
</script>
<template>
  <ShowcaseSection id="forms" title="Forms" :index="2">
    <template #lead
      >Labels sit above fields. Errors say what happened and how to fix it. Anything the learner
      writes at length is set in the reading face.</template
    >
    <ShowcaseSpecimen
      id="specimen-field-input"
      label="Field and Input"
      note="A Field wires its label, hint and error to the control inside it"
      layout="grid"
    >
      <UiField label="Stack" hint="Languages and tools you use at work.">
        <UiInput v-model="text" />
      </UiField>
      <UiField label="Search topics" optional>
        <UiInput v-model="empty" type="search" icon="search" placeholder="Event loop" />
      </UiField>
      <UiField label="Token name" error="Enter a name so you can tell tokens apart.">
        <UiInput v-model="empty" placeholder="Laptop" />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-input-states" label="Input · states" layout="grid">
      <UiField label="Empty" hint="The placeholder is an example, never the label.">
        <UiInput v-model="empty" placeholder="TypeScript, Go, Rust" />
      </UiField>
      <UiField label="Filled">
        <UiInput v-model="text" />
      </UiField>
      <UiField label="Invalid, filled" error="A Track with this Track Slug already exists.">
        <UiInput model-value="postgres-internals" mono />
      </UiField>
      <UiField label="Read only" hint="Can be selected and copied.">
        <UiInput model-value="https://startodel.com/mcp" mono readonly />
      </UiField>
      <UiField label="Disabled" hint="Set by GitHub.">
        <UiInput model-value="alice" disabled />
      </UiField>
      <UiField label="Disabled, empty">
        <UiInput model-value="" placeholder="Not available yet" disabled />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-input-sizes" label="Input · sizes" layout="grid">
      <UiField label="Small">
        <UiInput v-model="text" size="sm" icon="search" />
      </UiField>
      <UiField label="Medium">
        <UiInput v-model="text" icon="search" />
      </UiField>
      <UiField label="Large">
        <UiInput v-model="text" size="lg" icon="search" />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-code-input"
      label="Code input"
      note="One field drawn as cells. Paste and autofill work. The last digit emits complete"
      layout="grid"
    >
      <UiField label="Code from the email" hint="Type or paste six digits.">
        <UiCodeInput v-model="oneTimeCode" />
      </UiField>
      <UiField label="Wrong code" error="Incorrect code. Attempts left: 4.">
        <UiCodeInput v-model="noCode" />
      </UiField>
      <UiField label="Disabled">
        <UiCodeInput model-value="2048" disabled />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-input-trailing"
      label="Input · icon and trailing action"
      note="A click on the icon or the padding lands in the field"
      layout="grid"
    >
      <UiField label="Server URL">
        <UiInput model-value="https://startodel.com/mcp" icon="link" mono readonly>
          <template #trailing>
            <UiButton size="sm" variant="ghost" icon="copy" label="Copy" />
          </template>
        </UiInput>
      </UiField>
      <UiField label="Add a technology" hint="Enter or a comma adds it.">
        <UiTagInput placeholder="Elixir" @add="notify({ title: 'Added ' + $event.join(', ') })" />
      </UiField>
      <UiField label="Filter" error="Nothing matches. Try a shorter word.">
        <UiInput model-value="evnt loop" icon="search">
          <template #trailing>
            <UiButton size="sm" variant="ghost" icon="x" label="Clear" />
          </template>
        </UiInput>
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-field-long"
      label="Field · long label and long error"
      note="Text wraps. The control never moves sideways"
      layout="grid"
    >
      <UiField
        label="The name other people will see on your Public Profile"
        optional
        hint="Up to 60 characters. Shown next to every Public Track you publish, so pick one you are comfortable with."
      >
        <UiInput v-model="text" />
      </UiField>
      <UiField
        label="Track Slug"
        error="Use lowercase Latin letters, digits and hyphens only. The address must start with a letter and be at most 60 characters long."
      >
        <UiInput model-value="Postgres Internals!" mono />
      </UiField>
      <UiField label="Without a note">
        <UiInput v-model="text" />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-form-row"
      label="Form row"
      note="Fields with and without notes share a baseline"
      layout="block"
    >
      <form class="s-form-row" @submit.prevent>
        <UiField label="Token name" hint="For example, the machine it lives on.">
          <UiInput v-model="text" name="token-name" autocomplete="off" />
        </UiField>
        <UiField label="Grade">
          <UiSelect v-model="grade" :options="grades" />
        </UiField>
        <UiButton class="s-form-row__action" variant="primary" icon="plus">Create token</UiButton>
      </form>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-textarea"
      label="Textarea"
      note="Answers are written in Literata"
      layout="grid"
    >
      <UiField label="Your answer" hint="Explain it as you would to a colleague.">
        <UiTextarea v-model="answer" :rows="4" />
      </UiField>
      <UiField label="Empty">
        <UiTextarea v-model="empty" :rows="4" placeholder="Start with the short version." />
      </UiField>
      <UiField label="Invalid" error="Write an answer before you submit.">
        <UiTextarea v-model="empty" :rows="4" />
      </UiField>
      <UiField label="Read only" hint="Submitted answers cannot be edited.">
        <UiTextarea :model-value="answer" :rows="4" readonly />
      </UiField>
      <UiField label="Disabled">
        <UiTextarea :model-value="answer" :rows="4" disabled />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-select"
      label="Select"
      note="Typeahead, arrow keys, Home and End"
      layout="grid"
    >
      <UiField label="Grade" hint="Sets the depth of new Lessons.">
        <UiSelect v-model="grade" :options="grades" />
      </UiField>
      <UiField label="Nothing chosen">
        <UiSelect v-model="none" :options="grades" placeholder="Choose a grade" />
      </UiField>
      <UiField label="Invalid" error="Choose a grade to continue.">
        <UiSelect v-model="none" :options="grades" placeholder="Choose a grade" />
      </UiField>
      <UiField label="Disabled">
        <UiSelect v-model="grade" :options="grades" disabled />
      </UiField>
      <UiField label="Small">
        <UiSelect v-model="grade" size="sm" :options="grades" />
      </UiField>
      <UiField label="Large">
        <UiSelect v-model="grade" size="lg" :options="grades" />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-combobox"
      label="Combobox"
      note="Filters as you type"
      layout="grid"
    >
      <UiField label="Main language" hint="Pick one or type to filter.">
        <UiCombobox v-model="language" :options="languages" placeholder="TypeScript" />
      </UiField>
      <UiField label="Invalid" error="Choose a language from the list.">
        <UiCombobox v-model="noLanguage" :options="languages" placeholder="TypeScript" />
      </UiField>
      <UiField label="Disabled">
        <UiCombobox v-model="language" :options="languages" disabled />
      </UiField>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-checkbox-switch" label="Checkbox, Switch" layout="grid">
      <div class="s-stack">
        <UiCheckbox v-model="agreed">I accept the terms for Public Tracks</UiCheckbox>
        <UiCheckbox :model-value="false" invalid>Required and not ticked</UiCheckbox>
        <UiCheckbox :model-value="true" disabled>Ticked and disabled</UiCheckbox>
        <UiCheckbox :model-value="false" disabled>Disabled</UiCheckbox>
      </div>
      <div class="s-stack">
        <UiSwitch v-model="publicTrack">Public Track</UiSwitch>
        <UiSwitch :model-value="false">Show my Public Profile</UiSwitch>
        <UiSwitch :model-value="true" disabled>Disabled, on</UiSwitch>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-radio-group" label="Radio group" layout="grid">
      <UiRadioGroup v-model="grade" label="Grade" :options="grades" />
      <UiRadioGroup v-model="grade" label="Grade" variant="cards" :options="gradeCards" />
      <UiRadioGroup v-model="grade" label="Grade" :options="grades" disabled />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-form-errors"
      label="Form error summary"
      note="Shown above a form after a failed submit. Each line jumps to its field"
      layout="stack"
    >
      <UiFormErrors
        :errors="[
          { field: 'f-summary-name', message: 'Enter a name so you can tell tokens apart.' },
          { field: 'f-summary-grade', message: 'Choose a grade to continue.' },
        ]"
      />
      <div class="s-columns">
        <UiField
          label="Token name"
          for="f-summary-name"
          error="Enter a name so you can tell tokens apart."
        >
          <UiInput v-model="empty" />
        </UiField>
        <UiField label="Grade" for="f-summary-grade" error="Choose a grade to continue.">
          <UiSelect v-model="none" :options="grades" placeholder="Choose a grade" />
        </UiField>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-choice-chips-one" label="Choice chips · one" layout="stack">
      <UiChoiceChips
        v-model="goal"
        legend="Goal"
        name="goal"
        :options="[
          { value: 'depth', label: 'Go deeper in my stack' },
          { value: 'interview', label: 'Prepare for interviews' },
          { value: 'switch', label: 'Move to a new stack' },
        ]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-choice-chips-many" label="Choice chips · many" layout="stack">
      <UiChoiceChips
        v-model="stack"
        legend="Stack"
        name="stack"
        multiple
        :options="['TypeScript', 'Go', 'Rust', 'PostgreSQL', 'Kubernetes']"
      />
      <UiChoiceChips
        :model-value="['Go']"
        legend="Disabled"
        name="stack-disabled"
        multiple
        disabled
        :options="['TypeScript', 'Go', 'Rust']"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-question"
      label="Question"
      note="One question of a short form, in plain words, with its hint and error"
      layout="grid"
    >
      <UiQuestion title="What do you want to achieve?" hint="Choose one or more.">
        <UiChoiceChips
          v-model="stack"
          legend="What do you want to achieve?"
          hide-legend
          name="question-goals"
          multiple
          :options="['TypeScript', 'PostgreSQL', 'Rust']"
        />
      </UiQuestion>
      <UiQuestion title="How experienced are you?" error="Choose your experience">
        <UiRadioGroup v-model="none" label="Experience" name="question-grade" :options="grades" />
      </UiQuestion>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-questionnaire"
      label="Questionnaire"
      note="The Onboarding Questionnaire as one form. Submit it empty to see what is missing"
      layout="block"
    >
      <UiQuestionnaire @submit="notify({ title: 'Answers saved', tone: 'success' })" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-chip" label="Chip">
      <UiChip
        v-for="chip in chips"
        :key="chip"
        removable
        @remove="chips = chips.filter((c) => c !== chip)"
        >{{ chip }}</UiChip
      >
      <UiChip tone="copper">senior</UiChip>
      <UiChip>read only</UiChip>
      <UiButton
        v-if="chips.length < 3"
        size="sm"
        variant="ghost"
        icon="plus"
        @click="chips = ['TypeScript', 'Vue', 'PostgreSQL']"
        >Reset</UiButton
      >
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
