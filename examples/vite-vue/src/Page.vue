<script setup lang="ts">
import { bbField } from "@bgunnarsson/binbraco-vue";
import { computed } from "vue";
import Blocks from "./Blocks.vue";
import { fetchItems, usePublished, type BlockList, type Item, type Media } from "./delivery.js";
import ProjectGrid from "./ProjectGrid.vue";

type Project = Item<{ summary?: string; location?: string; year?: number; sector?: string; image?: Media; blocks?: BlockList }>;
type ProjectList = Item<{ heading?: string; intro?: string }>;

/** The document by its type, marked as the Razor views mark it. */
const props = defineProps<{ page: Item }>();
const project = computed(() => props.page as Project);
const list = computed(() => props.page as ProjectList);

/** A project list's projects are published content; only the list's own fields are the draft's. */
const projects = usePublished(
  (signal) => (props.page.contentType === "projectList" ? fetchItems(`fetch=children:${props.page.id}`, signal) : Promise.resolve([])),
  [() => props.page.id],
);
</script>

<template>
  <article v-if="page.contentType === 'project'">
    <section class="section">
      <h1>{{ page.name }}</h1>
      <p v-bind="bbField('summary', page)" class="lead">{{ project.properties.summary }}</p>
      <dl class="facts">
        <div v-bind="bbField('location', page)"><dt>Location</dt><dd>{{ project.properties.location }}</dd></div>
        <div v-bind="bbField('year', page)"><dt>Completed</dt><dd>{{ project.properties.year }}</dd></div>
        <div v-bind="bbField('sector', page)"><dt>Sector</dt><dd>{{ project.properties.sector }}</dd></div>
      </dl>
    </section>
    <img v-bind="bbField('image', page)" class="wide-image" :src="project.properties.image?.[0]?.url" alt="" />
    <div v-bind="bbField('blocks', page)">
      <Blocks :blocks="project.properties.blocks" />
    </div>
  </article>
  <section v-else-if="page.contentType === 'projectList'" class="section">
    <h1 v-bind="bbField('heading', page)">{{ list.properties.heading }}</h1>
    <p v-bind="bbField('intro', page)" class="lead">{{ list.properties.intro }}</p>
    <ProjectGrid :projects="projects" />
  </section>
  <div v-else v-bind="bbField('blocks', page)">
    <Blocks :blocks="page.properties.blocks as BlockList" />
  </div>
</template>
