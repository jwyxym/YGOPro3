<template>
	<main class = 'ygopro3__duel' :class = '{ replaying : connect.replaying }'>
		<TransitionGroup tag = 'div' name = 'opacity'>
			<Single
				v-if = '!connect.state && !model'
				@connect = 'connect.on'
				key = '0'
			/>
			<Server
				v-if = '!connect.state && model === 1'
				@connect = 'connect.on'
				key = '0'
			/>
			<Replay
				v-if = '!connect.state && model === 2'
				@connect = 'connect.on'
				key = '0'
			/>
			<Wait
				v-if = 'connect.state === 1'
				:player = 'connect.wait.players'
				:self = 'connect.wait.self'
				:info = 'connect.wait.info'
				@kick = 'connect.wait.kick'
				@deck = 'connect.wait.deck.send'
				@chk = 'connect.wait.deck.chk'
				@duelist = 'connect.wait.duelist'
				@watcher = 'connect.wait.watcher'
				@connect = 'connect.on'
				@disconnect = 'connect.close'
				key = '1'
			/>
			<Scene
				v-if = 'connect.state === 2'
				class = 'scene__host'
				key = '2'
			/>
			<Card_info
				v-model = 'connect.duel.card'
				:revision = 'connect.duel.card_info_version'
				:width = 'card_info.width'
				:height = 'card_info.height'
				v-if = 'connect.state > 1 && connect.duel.card'
				@about = '(n) => connect.duel.about = n'
				key = '3'
			/>
			<RPS
				v-if = 'connect.state === 2 && connect.duel.rps.show'
				@click = 'async (v : number) => {
					connect.duel.rps.show = false;
					await connect.duel.rps.send(v);
				}'
				key = '4'
			/>
			<Phase
				v-if = 'connect.state === 2'
				key = '5'
			/>
			<Lp
				v-if = 'connect.state === 2'
				:value = 'connect.duel.player[0].lp_effect.value'
				:id = 'connect.duel.player[0].lp_effect.id'
				:index = '0'
				@end = '(id : number) => {
					if (connect.duel.player[0].lp_effect.id === id)
						connect.duel.player[0].lp_effect.value = 0;
				}'
				key = '6'
			/>
			<Lp
				v-if = 'connect.state === 2'
				:value = 'connect.duel.player[1].lp_effect.value'
				:id = 'connect.duel.player[1].lp_effect.id'
				:index = '1'
				@end = '(id : number) => {
					if (connect.duel.player[1].lp_effect.id === id)
						connect.duel.player[1].lp_effect.value = 0;
				}'
				key = '7'
			/>
			<Avatar
				class = 'avatar__first'
				v-if = 'connect.duel.player[0].index > - 1'
				:time = 'connect.duel.player[0].time'
				:time_limited = 'connect.wait.info.time_limit > 0'
				:lp = 'connect.duel.player[0].lp'
				:name = 'connect.duel.player[0].name'
				:desc = 'Array.from(connect.duel.player[0].desc.keys())'
				:style = "{ '--top' : `${card_info.height}px` }"
				:time_on = 'connect.duel.player[0].time_on'
				:index = '0'
				key = '8'
			/>
			<Avatar
				class = 'avatar__last'
				v-if = 'connect.duel.player[1].index > - 1'
				:time = 'connect.duel.player[1].time'
				:time_limited = 'connect.wait.info.time_limit > 0'
				:lp = 'connect.duel.player[1].lp'
				:name = 'connect.duel.player[1].name'
				:desc = 'Array.from(connect.duel.player[1].desc.keys())'
				:time_on = 'connect.duel.player[1].time_on'
				:index = '1'
				key = '9'
			/>
			<Side
				:ref = '(el) => (side.el = el as InstanceType<typeof Side> | null)'
				v-if = 'connect.state === 3 && side.show && connect.wait.deck.current'
				:height = 'side.height'
				:width = 'side.width'
				:count = 'side.count'
				:deck = 'connect.wait.deck.current'
				:del = 'false'
				@card = '(card : string | number) => connect.duel.card = card'
				key = '10'
			/>
			<About
				v-if = 'connect.state > 1 && connect.duel.about'
				v-model:card = 'connect.duel.about'
				@click = '(id) => connect.duel.card = id'
			/>
		</TransitionGroup>
		<div>
			<Button
				:content = 'mainGame.get.text(I18N_KEYS.EXIT)'
				@click = 'exit'
				key = '0'
			/>
			<Button
				:content = 'mainGame.get.text(I18N_KEYS.DUEL_AI)'
				@click = 'connect.duel.ai'
				v-show = 'connect.state === 1'
				key = '1'
			/>
			<Button
				:content = 'mainGame.get.text(I18N_KEYS.DUEL_SURRENDER)'
				@click = "async () => dialog({
							title : mainGame.get.text(I18N_KEYS.DUEL_SURRENDER_TITLE)
						}, mainGame.get.system(KEYS.SETTING_CHK_SURRENDER)
					).then(async i => i ? await connect.send?.(new Msg().write.uint8(CTOS.SURRENDER))
						: undefined)
				"
				v-show = 'connect.state === 2 && !replay.on'
				key = '2'
			/>
			<Button
				:content = 'mainGame.get.text(connect.state === 3 ? I18N_KEYS.CONFIRM : I18N_KEYS.DUEL_DECK_CONFIRM)'
				@click = 'update_side'
				v-show = 'connect.state >= 3 && !replay.on'
				key = '3'
			/>
			<Button
				:content = 'mainGame.get.text(I18N_KEYS.DUEL_DECK_RESTORE)'
				@click = 'async () => {
					side.show = false;
					await mainGame.sleep(100);
					side.show = true;
				}'
				v-show = 'connect.state === 3 && !replay.on'
				key = '4'
			/>
			<Button
				:content = 'mainGame.get.text(I18N_KEYS.DUEL_HISTORY)'
				@click = 'connect.chat.on'
				v-show = 'connect.state'
				key = '5'
			/>
			<var-menu
				:close-on-click-reference = 'true'
				v-show = 'connect.state && !replay.on'
				placement = 'top-start'
				key = '6'
				v-model:show = 'page.chain.show'
			>
				<Button
					:content = 'mainGame.get.text([
						I18N_KEYS.DUEL_CHAIN_SELECT_NONE,
						I18N_KEYS.DUEL_CHAIN_SELECT_ABLE,
						I18N_KEYS.DUEL_CHAIN_SELECT_AUTO,
						I18N_KEYS.DUEL_CHAIN_SELECT_ALL,
					][connect.duel.chaining])'
				/>
				<template #menu>
					<var-cell
						ripple
						v-for = '(i, v) in [
							I18N_KEYS.DUEL_CHAIN_SELECT_NONE,
							I18N_KEYS.DUEL_CHAIN_SELECT_ABLE,
							I18N_KEYS.DUEL_CHAIN_SELECT_AUTO,
							I18N_KEYS.DUEL_CHAIN_SELECT_ALL,
						]'
						@click = '() => {
							connect.duel.chaining = v as 0 | 1 | 2 | 3;
							page.chain.show = false;
						}'
					>
						{{ mainGame.get.text(i) }}
					</var-cell>
				</template>
			</var-menu>
			<Button
				:content = 'mainGame.get.text(I18N_KEYS.CONFIRM)'
				class = 'ygopro3__duel__confirm'
				@click = 'connect.duel.select.chain.confirm'
				v-show = 'connect.state === 2 && connect.duel.select.chain.show'
				key = '7'
			/>
			<Button
				v-show = 'connect.state === 2 && replay.on'
				:content = 'mainGame.get.text(replay.paused ? I18N_KEYS.REPLAY_RESUME : I18N_KEYS.REPLAY_PAUSE)'
				:disabled = 'replay.lock'
				@click = 'replay.toggle()'
			/>
			<Button
				v-show = 'connect.state === 2 && replay.on && replay.paused'
				:content = 'mainGame.get.text(I18N_KEYS.REPLAY_NEXT)'
				:disabled = 'replay.lock'
				@click = 'replay.step(1)'
			/>
			<Button
				v-show = 'connect.state === 2 && replay.on && replay.paused'
				:content = 'mainGame.get.text(I18N_KEYS.REPLAY_PREVIOUS)'
				:disabled = 'replay.lock || !replay.paused'
				@click = 'replay.step(-1)'
			/>
		</div>
		<TransitionGroup tag = 'div' name = 'bottom_in'>
			<Select_Cards
				v-if = 'connect.duel.select.cards.show'
				:cards = 'connect.duel.select.cards.cards'
				:min = 'connect.duel.select.cards.min'
				:max = 'connect.duel.select.cards.max'
				:title = 'connect.duel.select.cards.title'
				:cancelable = 'connect.duel.select.cards.cancelable'
				:selected = 'connect.duel.select.cards.selected'
				:validate = 'connect.duel.select.cards.validate'
				@exit = '(i ?: Client_Card | Array<Client_Card>) => connect.duel.select.cards.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '0'
			/>
			<Select_Group
				v-if = 'connect.duel.select.group.show'
				:select = 'connect.duel.select.group.select'
				:unselect = 'connect.duel.select.group.unselect'
				:min = 'connect.duel.select.group.min'
				:max = 'connect.duel.select.group.max'
				:title = 'connect.duel.select.group.title'
				:cancelable = 'connect.duel.select.group.cancelable'
				@exit = '(i ?: Client_Card) => connect.duel.select.group.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '1'
			/>
			<Select_Codes
				v-if = 'connect.duel.select.code.show'
				:cards = 'connect.duel.select.code.codes'
				:title = 'connect.duel.select.code.title'
				@exit = '(i ?: number) => connect.duel.select.code.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '2'
			/>
			<Select_Number
				v-if = 'connect.duel.select.number.show'
				:number = 'connect.duel.select.number.array'
				:title = 'connect.duel.select.number.title'
				@exit = '(i ?: number) => connect.duel.select.number.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '3'
			/>
			<Select_Option
				v-if = 'connect.duel.select.option.show'
				:options = 'connect.duel.select.option.array'
				:title = 'connect.duel.select.option.title'
				:cancelable = 'connect.duel.select.option.cancelable'
				@exit = '(i ?: number) => connect.duel.select.option.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '4'
			/>
			<Select_Race
				v-if = 'connect.duel.select.race.show'
				:available = 'connect.duel.select.race.available'
				:title = 'connect.duel.select.race.title'
				:ct = 'connect.duel.select.race.count'
				@exit = '(i ?: number | Array<number>) => connect.duel.select.race.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '5'
			/>
			<Select_Attribute
				v-if = 'connect.duel.select.attribute.show'
				:available = 'connect.duel.select.attribute.available'
				:title = 'connect.duel.select.attribute.title'
				:ct = 'connect.duel.select.attribute.count'
				@exit = '(i ?: number | Array<number>) => connect.duel.select.attribute.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '6'
			/>
			<Select_Pos
				v-if = 'connect.duel.select.pos.show'
				:pos = 'connect.duel.select.pos.pos'
				:title = 'connect.duel.select.pos.title'
				:id = 'connect.duel.select.pos.id'
				@exit = '(i ?: number | Array<number>) => connect.duel.select.pos.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '7'
			/>
			<Select_Counter
				v-if = 'connect.duel.select.counter.show'
				:cards = 'connect.duel.select.counter.cards'
				:counter = 'connect.duel.select.counter.counter'
				:title = 'connect.duel.select.counter.title'
				:count = 'connect.duel.select.counter.count'
				:counts = 'connect.duel.select.counter.counts'
				@exit = '(i ?: number | Array<number>) => connect.duel.select.counter.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '8'
			/>
			<Select_Sort
				v-if = 'connect.duel.select.sort.show'
				:cards = 'connect.duel.select.sort.cards'
				:title = 'connect.duel.select.sort.title'
				@exit = '(i ?: number | Array<number>) => connect.duel.select.sort.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '9'
			/>
			<Select_Plaid
				v-if = 'connect.duel.select.plaid.show'
				:plaids = 'connect.duel.select.plaid.plaids'
				:cards = 'connect.duel.select.plaid.cards'
				:title = 'connect.duel.select.plaid.title'
				:min = 'connect.duel.select.plaid.min'
				:cancelable = 'connect.duel.select.plaid.cancelable'
				@exit = '(i ?: Plaid) => connect.duel.select.plaid.confirm?.(i)
					?? connect.response?.(i)'
				@click = 'duel.click'
				key = '10'
			/>
		</TransitionGroup>
		<TransitionGroup tag = 'div' name = 'right_in'>
			<Chain
				v-if = 'connect.duel.chain.length && !connect.duel.cards.length'
				:cards = 'connect.duel.chain'
				@click = 'duel.click'
				key = '0'
			/>
			<Cards
				v-if = 'connect.duel.cards.length'
				:cards = 'connect.duel.cards'
				@click = 'duel.click'
				key = '1'
			/>
			<Log
				v-show = 'connect.chat.show'
				@exit = 'connect.chat.off'
				key = '2'
			/>
		</TransitionGroup>
		<PicHint
			:pic = 'connect.duel.hint_pic'
		/>
		<Win
			v-model:show = 'connect.duel.win.show'
			:replay = 'toRaw(connect.protocol!) instanceof Replay3D'
			:title = 'connect.duel.win.title'
			:message = 'connect.duel.win.message'
			@confirm = '(name : string) => connect.duel.win.resolve?.(name)'
			@cancel = '() => connect.duel.win.resolve?.()'
		/>
	</main>
</template>
<script setup lang = 'ts'>
	import { computed, onUnmounted, reactive, toRaw, watch } from 'vue';
	import { Replay3D } from './ygo-protocol/yrp3d';

	import Button from '@/ui/button.vue';
	import dialog, { close } from '@/ui/dialog';
	import Card_info from '@/pages/deck/card_info.vue';
	import Side from '@/pages/deck/drag.vue';
	import Deck from '@/pages/deck/deck';

	import mainGame from '@/script/game';
	import { I18N_KEYS } from '@/script/language/i18n';
	import GLOBAL from '@/script/scale';
	import { KEYS } from '@/script/constant';

	import Server from './server.vue';
	import Wait from './wait.vue';
	import Single from './single.vue';
	import Replay from './replay.vue';
	import About from './about.vue';
	import connect from './connect';

	import Log from './log/log.vue';

	import PicHint from './scene/pic_hint.vue';
	import Avatar from './scene/avatar.vue';
	import Lp from './scene/lp.vue';
	import RPS from './scene/rps.vue';
	import Scene, { duel } from './scene/scene';
	import Phase from './scene/phase';
	import Chain from './scene/chain.vue';
	import Cards from './scene/cards.vue';
	import Win from './scene/win.vue';
	import type Client_Card from './scene/client_card';
	import type Plaid from './scene/plaid';

	import Select_Cards from './selecter/cards.vue';
	import Select_Group from './selecter/group.vue';
	import Select_Codes from './selecter/code.vue';
	import Select_Number from './selecter/number.vue';
	import Select_Option from './selecter/option.vue';
	import Select_Race from './selecter/race.vue';
	import Select_Attribute from './selecter/attribute.vue';
	import Select_Plaid from './selecter/plaid.vue';
	import Select_Pos from './selecter/pos.vue';
	import Select_Counter from './selecter/counter.vue';
	import Select_Sort from './selecter/sort.vue';

	import { CTOS } from './ygo-protocol/network';
	import Msg from './ygo-protocol/msg';

	const page = reactive({
		chain : {
			show : false
		}
	});

	const card_info = {
		width : 360,
		height : GLOBAL.HEIGHT * 0.8
	};
	
	const side = reactive({
		show : true,
		count : mainGame.get.system(KEYS.SETTING_CT_SIDE_PRELINE) as number,
		width : (GLOBAL.WIDTH - 360) * 0.9 / 1.6 + 40,
		height : GLOBAL.HEIGHT * 0.9,
		el : null as InstanceType<typeof Side> | null
	});

	const replay = reactive({
		on : computed(() => connect.protocol instanceof Replay3D),
		lock : false,
		paused : false,
		toggle : async function () {
			const queue = connect.protocol?.queue;
			if (!queue || !this.on || this.lock)
				return;
			this.lock = true;
			try {
				queue.isPaused ? queue.start() : queue.pause();
				this.paused = queue.isPaused;
				if (this.paused)
					await queue.onPendingZero();
			} finally {
				this.lock = false;
			}
		},
		step : async function (i : - 1 | 1) : Promise<void> {
			const protocol = connect.protocol as Replay3D | undefined;
			const queue = connect.protocol?.queue;
			if (!protocol || !queue || !queue.size || !this.on || this.lock || (i < 0 && protocol.step <= 1))
				return;
			this.lock = true;
			try {
				if (i > 0) {
					queue.once('active', () => {
						if (queue.size > 1)
							queue.pause();
					});
					queue.start();
					await queue.onPendingZero();
				} else {
					connect.replaying = true;
					connect.resetReplay();
					if (duel.btn) {
						duel.btn.span.textContent = '';
						duel.btn.span.classList.remove('show');
					}
					await Promise.all(duel.plaids.map((zone : Plaid) : Promise<void> => zone.set.forbbiden(false)));
					while (duel.cards.length)
						duel.remove.card(duel.cards[duel.cards.length - 1]);
					await protocol.seek(protocol.step - 1);
					await duel.update([], true);
				}
			} finally {
				if (i < 0)
					connect.replaying = false;
				this.lock = false;
			}
		}
	});

	onUnmounted(connect.clear);

	const exit = async () => connect.state ? (async () => {
		if (await dialog({
			title : mainGame.get.text(I18N_KEYS.DECK_EXIT),
		}, mainGame.get.system(KEYS.SETTING_CHK_EXIT_SERVER)))
			connect.close();
	})() : emit('exit');

	const update_side = async () : Promise<void> => {
		if (connect.state === 3) {
			const deck = side.el?.to_deck('') ?? new Deck();
			await connect.on(deck);
		}
	};

	const emit = defineEmits<{
		exit : []
	}>();

	watch(() => connect.duel.select.confirm.show, (n : boolean) => {
		if (n)
			dialog({
				title : connect.duel.select.confirm.title,
				message : connect.duel.select.confirm.message,
				closeOnKeyEscape : false,
				lockScroll : false,
				overlay : false
			}, connect.duel.select.confirm.chk)
				.then(async (i : boolean) => await (
					connect.duel.select.confirm.confirm?.(i)
						?? connect.response?.(i)
				));
		else close();
	});
	watch(() => replay.on, () => {
		replay.lock = false;
		replay.paused = false;
	});
	
	const props = defineProps<{
		/*
			0: single;
			1: server;
			2: replay;
		*/
		model : 0 | 1 | 2
	}>();
</script>
<style scoped lang = 'scss'>
	main {
		&.replaying :deep(*) {
			transition: none !important;
			animation: none !important;
		}
		position: relative;
		height: calc(var(--height) * 0.9);
		width: calc(var(--width) * 0.9);
		[media = 'mobile'] & {
			--tab-font-size: 24px;
			--tab-active-font-size: 24px;
		}
		> div:first-child {
			height: 100%;
			width: 100%;
			position: absolute;
			left: 50%;
			top: 50%;
			transform: translate(-50%, -50%);
			> div {
				position: absolute;
				left: 50%;
				top: 50%;
				transform: translate(-50%, -50%);
			}
			> main {
				position: fixed;
				left: 50%;
				transform: translateX(-50%);
			}
			.info {
				position: fixed;
				left: 0;
				top: 0;
				transform: translateX(calc(-70px - var(--left) / var(--scale)));
				background-color: transparent !important;
				border: 1px solid white;
			}
			.rps {
				position: fixed;
				top: 100%;
				transform: translate(-50%, calc(var(--top) / var(--scale) - 100px));
			}
			> .lp {
				left: 0;
				top: 0;
				width: 100%;
				height: 100%;
				transform: none;
			}
			.avatar {
				position: fixed;
				top: 0;
			}
			.avatar__first {
				left: 0;
				[media = 'mobile'] & {
					transform:
						scale(140%)
						translate(calc(50px - var(--left) / var(--scale)), calc(var(--top) - 230px));
				}
				[media = 'pc'] & {
					transform: translate(calc(-50px - var(--left) / var(--scale)), calc(var(--top) + 20px));
				}
			}
			.avatar__last {
				right: 0;
				[media = 'mobile'] & {
					transform:
						scale(140%)
						translate(calc(var(--left) / var(--scale) + 200px), 0);
				}
				[media = 'pc'] & {
					transform: translate(calc(var(--left) / var(--scale) + 500px), 0);
				}
			}
			[media = 'mobile'] .scene__host {
				opacity: 1 !important;
				transition: none !important;
			}
		}
		> div:nth-child(2) {
			position: absolute;
			right: 0;
			bottom: 0;
			display: flex;
			flex-direction: column-reverse;
			[media = 'mobile'] & {
				gap: 25px;
			}
			[media = 'pc'] & {
				gap: 5px;
			}
			.var-button {
				width: 90px !important;
				[media = 'mobile'] & {
					transform: scale(160%);
				}
			}
			.ygopro3__duel__confirm {
				color: yellow !important;
			}
		}
	}
	.opacity {
		&-enter-active,
		&-leave-active {
			transition: opacity 0.2s ease;
		}

		&-enter-from,
		&-leave-to {
			opacity: 0;
		}

		&-enter-to,
		&-leave-from {
			opacity: 1;
		}
	}
	.bottom_in {
		&-enter-active,
		&-leave-active {
			transition: transform 0.1s ease;
		}

		&-enter-from,
		&-leave-to {
			transform: translateY(calc(100% / var(--scale)));
		}

		&-enter-to,
		&-leave-from {
			transform: translateY(calc(var(--top) / var(--scale)));
		}
	}
	.right_in {
		&-enter-active,
		&-leave-active {
			transition: transform 0.1s ease;
		}

		&-enter-from,
		&-leave-to {
			transform: translate(calc(100% / var(--scale)), -50%);
		}

		&-enter-to,
		&-leave-from {
			transform: translate(calc(var(--left) / var(--scale) - 10px), -50%);
		}
	}
</style>