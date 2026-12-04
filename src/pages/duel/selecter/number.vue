<template>
	<Selecter
		@confirm = "emit('exit', page.ct)"
		:cancelable = 'false'
		:confirmable = 'page.ct !== undefined'
		:width = 'GLOBAL.WIDTH * 0.3'
		:left = 'GLOBAL.WIDTH * 0.35'
	>
		<template #title>
			{{ title }}
		</template>
		<template #body>
			<div class = 'number'>
				<div>
					<Select
						v-model = 'page.ct'
						name = 'custom'
						:placeholder = 'title'
						:array = 'options'
					/>
				</div>
			</div>
		</template>
	</Selecter>
</template>
<script setup lang = 'ts'>
	import { computed, reactive } from 'vue';
	import GLOBAL from '@/script/scale';
	import Select from '@/ui/select.vue';
	import Selecter from './selecter.vue';

	const props = defineProps<{
		number : Array<number>;
		title : string;
	}>();

	const page = reactive({
		show : false,
		ct : undefined as undefined | number
	});

	const options = computed<Array<[number, number]>>(() => props.number
		.map((value, index) => ({ value, index }))
		.sort((a, b) => a.value - b.value)
		.map(({ value, index }) => [index, value])
	);

	const emit = defineEmits<{
		exit : [ct ?: number];
	}>();

</script>
<style scoped lang = 'scss'>
	.number {
		height: 100%;
		width: 100%;
		> :deep(div) {
			height: 100%;
			width: 100%;
			display: flex;
			justify-content: center;
			align-items: center;
			.var-select {
				width: 80%;
			}
		}
	}
</style>