<script setup lang="ts">
import { sampleUser } from "../sample";
</script>
<template>
  <UiFocusLayout :user="sampleUser">
    <UiTrackReset
      :learner="sampleUser.login"
      :track="{
        title: 'Node.js streams',
        slug: 'node-streams',
        id: '01978fa0-f50a-7158-a17f-68494092c94d',
      }"
      :counts="{
        reads: 3,
        lessonQuizzes: 2,
        exercises: 1,
        mastery: 2,
        scheduledReviews: 1,
        grills: 1,
        questions: 4,
      }"
    />
  </UiFocusLayout>
</template>
