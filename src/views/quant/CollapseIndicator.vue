<template>
  <component :is="expanded ? CaretUpOutlined : CaretDownOutlined" aria-hidden="true" />
</template>

<script setup lang="ts">
import { CaretDownOutlined, CaretUpOutlined } from '@ant-design/icons-vue'

withDefaults(defineProps<{ expanded?: boolean }>(), { expanded: false })
</script>
