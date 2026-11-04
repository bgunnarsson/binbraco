<script setup lang="ts">
import type { Item, Media } from "./delivery.js";

type Card = Item<{ image?: Media; location?: string; year?: number }>;

defineProps<{ projects?: Array<Card> }>();
</script>

<template>
  <div class="project-grid">
    <RouterLink v-for="project in projects" :key="project.id" class="project-card" :to="project.route.path">
      <img :src="project.properties.image?.[0]?.url" alt="" />
      <h3>{{ project.name }}</h3>
      <p>{{ project.properties.location }}, {{ project.properties.year }}</p>
    </RouterLink>
  </div>
</template>
