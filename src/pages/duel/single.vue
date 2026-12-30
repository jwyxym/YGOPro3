<template>
	<div class = 'single'>
		<span>{{ mainGame.get.text(I18N_KEYS.MENU_SINGLE) }}</span>
		<TransitionGroup tag = 'div' name = 'move_left' class = 'no-scrollbar'>
			<h2
				v-for = '(i, v) in page.list'
				:key = 'i[1]'
				:class = "{ 'selected' : page.selected === v }"
				@click = 'page.select(v)'
				class = 'pointer'
			>{{ i[0] }}</h2>
		</TransitionGroup>
		<transition name = 'opacity'>
			<var-form
				@submit = 'page.connect()'
				v-show = 'page.selected > - 1'
			>
				<div class = 'input'>
					<transition name = 'opacity'>
						<Input
							v-if = 'page.selected > - 1'
							:placeholder = 'mainGame.get.text(I18N_KEYS.SERVER_NAME)'
							v-model = 'page.name'
							:maxlength = '20'
						/>
					</transition>
				</div>
				<var-cell
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_LP)'
				>
					<template #extra>
						<var-counter
							:min = '0'
							:max = '100000'
							:step = '1000'
							input-width = '60px'
							v-model = 'page.start_lp'
						/>
					</template>
				</var-cell>
				<var-cell
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_HAND)'
				>
					<template #extra>
						<var-counter
							:min = '0'
							:max = '999'
							v-model = 'page.start_hand'
						/>
					</template>
				</var-cell>
				<var-cell
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_DRAW)'
				>
					<template #extra>
						<var-counter
							:min = '0'
							:max = '999'
							v-model = 'page.draw'
						/>
					</template>
				</var-cell>
				<var-cell
					v-if = "page.list[page.selected]?.[1] !== 'localhost'"
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_RPS)'
				>
					<template #extra>
						<var-checkbox v-model = 'page.rps'/>
					</template>
				</var-cell>
				<var-cell
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_NOSHUFFLE)'
				>
					<template #extra>
						<var-checkbox v-model = 'page.no_shuffle'/>
					</template>
				</var-cell>
				<var-cell
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_NOCHK)'
				>
					<template #extra>
						<var-checkbox v-model = 'page.no_chk'/>
					</template>
				</var-cell>
				<var-cell
					:title = 'mainGame.get.text(I18N_KEYS.SINGLE_P2P)'
					v-if = "page.list[page.selected]?.[1] === 'localhost'"
				>
					<template #extra>
						<var-checkbox v-model = 'page.p2p'/>
					</template>
				</var-cell>
				<div
					class = 'select'
					v-if = "page.list[page.selected]?.[1] === 'Lucky'"
				>
					<Select
						name = 'deck'
						v-model = 'page.deck'
						:rules = 'page.rule()'
						:clearable = 'true'
					/>
				</div>
				<div
					class = 'select'
					v-else-if = "page.list[page.selected]?.[1] === 'localhost'"
				>
					<Select
						name = 'lflist'
						v-model = 'page.lflist'
						:clearable = 'true'
					/>
				</div>
				<div>
					<Button
						:content = 'mainGame.get.text(I18N_KEYS.SERVER_START_DUEL)'
						native-type = 'submit'
					/>
				</div>
			</var-form>
		</transition>
	</div>
</template>
<script setup lang = 'ts'>
	import { onBeforeMount, onUnmounted, reactive, watch } from 'vue';
	import hotkeys from 'hotkeys-js';

	import mainGame from '@/script/game';
	import invoke from '@/script/invoke';
	import { I18N_KEYS } from '@/script/language/i18n';
	import { KEYS } from '@/script/constant';

	import Input from '@/ui/input.vue';
	import Button from '@/ui/button.vue';
	import Select from '@/ui/select.vue';

	import Deck from '@/pages/deck/deck';

	const page = reactive({
		p2p : mainGame.get.system(KEYS.SETTING_CHK_P2P) as boolean,
		deck : undefined as undefined | Deck,
		lflist : (mainGame.get.system(KEYS.SETTING_SINGLE_LFLIST) as string) || undefined,
		selected : -1,
		name : mainGame.get.system(KEYS.SETTING_SERVER_PLAYER_NAME) as string,
		list : [] as Array<[string, string, string]>,
		start_lp : mainGame.get.system(KEYS.SETTING_SINGLE_START_LP) as number,
		start_hand : mainGame.get.system(KEYS.SETTING_SINGLE_START_HAND) as number,
		draw : mainGame.get.system(KEYS.SETTING_SINGLE_DRAW) as number,
		rps : mainGame.get.system(KEYS.SETTING_SINGLE_RPS) as boolean,
		no_shuffle : mainGame.get.system(KEYS.SETTING_SINGLE_NO_SHUFFLE) as boolean,
		no_chk : mainGame.get.system(KEYS.SETTING_SINGLE_NO_CHK) as boolean,
		select : (v : number) => page.selected = page.selected === v ? -1 : v,
		rule : function () {
			const selected = this.list[page.selected];
			if (selected?.[1] === 'Lucky' && !this.deck)
				return mainGame.get.text(I18N_KEYS.SERVER_DECK_ERROR)
			return true;
		},
		connect : function () {
			const selected = this.list[this.selected];
			if (!selected || (selected[1] === 'Lucky' && !this.deck)) return;
			const host : boolean = selected[1] === 'localhost';
			const p2p : boolean = host && (mainGame.get.system(KEYS.SETTING_CHK_P2P) as boolean);
			emit('connect', {
				name : this.name,
				args : [{
						lflist : this.lflist ? mainGame.get.lflist(this.lflist).hash : 0,
						rule : 5,
						mode : 0,
						replayMode : 0,
						duelRule : false,
						noCheckDeck : this.no_chk,
						noShuffleDeck : this.no_shuffle,
						startLp : this.start_lp,
						startHand : this.start_hand,
						drawCount : this.draw,
						timeLimit : 0
					},
					host
						? ''
						: `Name=${selected[0]} Deck=${selected[1]} Dialog=${selected[2]}${this.rps ? ' Hand=1' : ''}`
				],
				deck : selected[1] === 'Lucky' ? this.deck?.name ?? '' : '',
				p2p
			});
		}
	});

	watch(() => page.p2p, (value : boolean) => { mainGame.set.system(KEYS.SETTING_CHK_P2P, value); });
	watch(() => page.lflist, (value : string | undefined) => { mainGame.set.system(KEYS.SETTING_SINGLE_LFLIST, value ?? ''); });
	watch(() => page.start_lp, (value : number) => { mainGame.set.system(KEYS.SETTING_SINGLE_START_LP, value); });
	watch(() => page.start_hand, (value : number) => { mainGame.set.system(KEYS.SETTING_SINGLE_START_HAND, value); });
	watch(() => page.draw, (value : number)  => { mainGame.set.system(KEYS.SETTING_SINGLE_DRAW, value); });
	watch(() => page.rps, (value : boolean) => { mainGame.set.system(KEYS.SETTING_SINGLE_RPS, value); });
	watch(() => page.no_shuffle, (value : boolean) => { mainGame.set.system(KEYS.SETTING_SINGLE_NO_SHUFFLE, value); });
	watch(() => page.no_chk, (value : boolean) => { mainGame.set.system(KEYS.SETTING_SINGLE_NO_CHK, value); });

	onBeforeMount(async () : Promise<void> => {
		page.list = ([[mainGame.get.text(I18N_KEYS.SINGLE_HOST), 'localhost', '']]  as Array<[string, string, string]>)
			.concat(await invoke.bot.list());
		if (page.lflist && !mainGame.lflist?.has(page.lflist))
			page.lflist = undefined;
		hotkeys('down, pagedown', () => {
			const len = page.list.length - 1;
			page.selected = page.selected >= len ? 0 : page.selected + 1;
		});
		hotkeys('up, pageup', () => {
			const len = page.list.length - 1;
			page.selected = page.selected <= 0 ? len : page.selected - 1;
		});
	});

	onUnmounted(() => {
		hotkeys.unbind('down, pagedown');
		hotkeys.unbind('up, pageup');
	});

	const emit = defineEmits<{
		connect : [server : {
			name : string;
			args : [any, string];
			deck : string;
			p2p : boolean;
		}];
	}>();
</script>
<style scoped lang = 'scss'>
	.single {
		display: flex;
		height: calc(var(--height) * 0.8);
		width: calc(var(--width) * 0.8);
		border-radius: 4px;
		background-color: rgba(0, 0, 0, 0.2);
		color: white;
		[media = 'mobile'] & {
			--cell-font-size: 24px;
			:deep(.var-counter),
			:deep(.var-checkbox) {
				transform: scale(140%);
			}
		}
		> span {
			position: absolute;
			[media = 'mobile'] & {
				font-size: 24px;
				top: -40px;
			}
			[media = 'pc'] & {
				top: -30px;
			}
		}
		> div, > form {
			height: 100%;
			width: calc(50% - 2px);
			border: 1px solid white;
		}
		> div {
			overflow-y: auto;
			overflow-x: hidden;
			h2 {
				transition: text-shadow 0.2s ease;
				transform: translateX(10px);
				[media = 'mobile'] & {
					font-size: 32px;
				}
				[media = 'pc'] & {
					font-size: 18px;
				}
			}
			.selected {
				text-shadow:
					0 0 5px aqua,
					0 0 10px aqua,
					0 0 20px aqua,
					0 0 40px aqua;
				transform: translateX(10px);
			}
		}
		> form {
			display: flex;
			flex-direction: column;
			align-items: center;
			> * {
				transition: opacity 0.2s ease;
			}
			.input {
				height: 100px;
				width: 80%;
				display: flex;
				align-items: center;
				.var-input {
					[media = 'mobile'] & {
						transform: scale(140%);
						width: 70%;
						transform-origin: left center;
					}
					[media = 'pc'] & {
						width: 100%;
					}
				}
			}
			.var-cell {
				[media = 'mobile'] & {
					height: 100px;
					.var-button {
						transform: scale(140%);
					}
				}
				[media = 'pc'] & {
					width: 80%;
				}
				:deep(.var-cell__extra) {
					height: 40px;
				}
			}
			.select {
				width: 80%;
				height: 80px;
				display: flex;
				justify-content: center;
				align-items: center;
				.var-select {
					[media = 'mobile'] & {
						transform: scale(140%);
						width: 70%;
					}
					[media = 'pc'] & {
						width: 100%;
					}
				}
			}
			> div:last-child {
				width: 80%;
				display: flex;
				justify-content: flex-end;
				align-items: center;
				[media = 'mobile'] & {
					height: 100px;
					.var-button {
						transform: scale(140%);
					}
				}
				[media = 'pc'] & {
					height: 60px;
				}
			}
		}
	}
	.move_left {
		&-enter-active,
		&-leave-active {
			transition: transform 0.2s ease;
		}

		&-enter-from,
		&-leave-to {
			transform: translateX(- var(--width));
		}

		&-enter-to,
		&-leave-from {
			transform: translateX(0);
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
</style>