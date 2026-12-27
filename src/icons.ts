import { defineComponent, h, type Component } from 'vue'
import {
  Adjustment, AddFour, AllApplication, ListTwo, Attention, Baby, Square, CheckCorrect, CheckOne, CheckSmall, CircleRightUp, CityOne,
  Close as ParkClose, CloseSmall, Copy, Creative, Crown, DataArrival, SettingComputer, Delete as ParkDelete, Airplay, Refresh as ParkRefresh, RefreshOne, Down, DownloadTwo,
  ClearFormat, ExpandDown, FileMusic as ParkFileMusic, FileRemoval, FileSuccess as ParkFileSuccess, Flag as ParkFlag, FolderMinus, FolderSuccess, Format, FormatBrush, GoStart as ParkGoStart, GoEnd as ParkGoEnd, FilePdf as ParkFilePdf, Left, Lightning, ListView, Local, Logout, Message, Moon as ParkMoon, More, MoreOne, MovieBoard, Outdoor, Socks,
  FolderConversion as ParkFolderConversion, Peoples, Pause, PlayOne, PlaybackProgress, Plus as ParkPlus, ReduceUser, Right, RightSmallUp, RightUser, Search as ParkSearch, SeoFolder, SettingOne, SettingTwo,
  Slide, SlideTwo, SortTwo, SplitTurnDownRight as ParkSplitTurnDownRight, SubtractSelection, SubtractSelectionOne, SunOne, Switch as ParkSwitch, Sync,
  Text as ParkText, VideoTwo, Undo, Up, UploadTwo, User as ParkUser, VipOne, Voice, VoiceOff, Wallet, Write,
} from '@icon-park/vue-next'
import '@icon-park/vue-next/styles/index.css'

// Keep existing call sites and Element Plus icon sizing while applying the chosen themes.
function icon(component: Component, theme: 'outline' | 'filled' = 'outline', fill = 'currentColor') {
  return defineComponent({
    name: 'AppIcon',
    setup: () => () => h(component, {
      theme, size: '1em', strokeWidth: 4,
      fill,
    }),
  })
}

const headerIconFill = 'url(#workbench-header-gradient)'

export const PromptTextIcon = icon(ParkText)
export const ShotVideoIcon = icon(VideoTwo)
export const MaterialListIcon = icon(ListTwo)
export const MaterialGridIcon = icon(AllApplication)
export const AdjustmentIcon = icon(Adjustment)
export const AddIcon = icon(ParkPlus)
export const ArrowDown = icon(Down)
export const ArrowUp = icon(Up)
export const ArrowLeft = icon(Left)
export const ArrowRight = icon(Right)
export const HomeBackIcon = icon(Logout)
export const PointBalanceIcon = icon(Lightning, 'filled', headerIconFill)
export const JimengIcon = defineComponent({
  name: 'JimengIcon',
  setup: () => () => h('span', { class: 'jimeng-glyph', 'aria-hidden': true }, '\ue001'),
})
export const LocalFileIcon = icon(Airplay)
export const RefreshOneIcon = icon(RefreshOne)
export const ReplaceFileIcon = icon(ParkRefresh)
export const OrganizeScriptIcon = icon(FormatBrush)
export const ClearFormatIcon = icon(ClearFormat)
export const CharacterNameListIcon = icon(ListView)
export const Check = icon(CheckSmall)
export const SquareIcon = icon(Square)
export const CheckCorrectIcon = icon(CheckCorrect)
export const CircleCheckFilled = icon(CheckOne, 'filled')
export const Close = icon(CloseSmall)
export const CloseBold = icon(CloseSmall)
export const CloseIcon = icon(ParkClose)
export const Coin = icon(Wallet)
export const OverwriteIcon = icon(Format)
export const OutfitDescriptionIcon = icon(Socks)
export const CopyDocument = icon(Copy)
export const CrownFilled = icon(Crown, 'filled')
export const DataAnalysis = icon(SlideTwo)
export const DataLine = icon(Slide)
export const Delete = icon(ParkDelete)
export const DeleteCharacterIcon = icon(ReduceUser)
export const Document = icon(SlideTwo)
export const DocumentCopy = icon(RightSmallUp)
export const DialogueTabIcon = icon(Message, 'filled', headerIconFill)
export const SettingComputerIcon = icon(SettingComputer)
export const Download = icon(DownloadTwo)
export const WriteIcon = icon(Write)
export const Expand = icon(ExpandDown)
export const ProjectFolder = icon(SeoFolder, 'filled', headerIconFill)
export const FolderConversion = icon(ParkFolderConversion)
export const ProjectFolderFilled = ProjectFolder
export const ArchiveFolder = icon(FolderSuccess)
export const HistoryFolder = icon(FolderMinus, 'filled', headerIconFill)
export const HistoryFolderFilled = HistoryFolder
export const FileMusic = icon(ParkFileMusic)
export const FileMusicFilled = icon(ParkFileMusic, 'filled')
export const FileRemovalFilled = icon(FileRemoval, 'filled')
export const FileSuccessFilled = icon(ParkFileSuccess, 'filled')
export const FilePdf = icon(ParkFilePdf)
export const FilePdfFilled = icon(ParkFilePdf, 'filled')
export const Flag = icon(ParkFlag, 'filled')
export const GoStart = icon(ParkGoStart)
export const GoEnd = icon(ParkGoEnd)
export const Grape = icon(Peoples)
export const MainCharacter = icon(RightUser)
export const Location = icon(CityOne)
export const PositionReference = icon(Local)
export const ScriptAnalysisIcon = icon(MovieBoard, 'filled', headerIconFill)
export const PreparationScriptImportIcon = icon(Creative, 'filled', headerIconFill)
export const PreparationCharacterImportIcon = icon(Baby, 'filled', headerIconFill)
export const PreparationCharacterIcon = icon(Peoples, 'filled')
export const PreparationDialogueIcon = icon(Message, 'filled')
export const PreparationShotIcon = icon(PlaybackProgress, 'filled')
export const Microphone = icon(Voice)
export const PlayIcon = icon(PlayOne, 'filled')
export const PauseIcon = icon(Pause)
export const VoiceFilled = icon(Voice, 'filled')
export const Moon = icon(ParkMoon)
export const MoreFilled = icon(More, 'filled')
export const MoreOneIcon = icon(MoreOne)
export const Mute = icon(VoiceOff)
export const Notebook = icon(Slide, 'filled', headerIconFill)
export const Plus = icon(AddFour)
export const Position = icon(Outdoor)
export const Refresh = icon(Sync)
export const UndoIcon = icon(Undo)
export const Search = icon(ParkSearch)
export const Setting = icon(SettingTwo)
export const ProjectSettingIcon = icon(SettingOne, 'filled', headerIconFill)
export const ProjectCardSettingIcon = icon(SettingOne)
export const Share = icon(CircleRightUp)
export const ShotTabIcon = icon(PlaybackProgress)
export const Sort = icon(SortTwo)
export const SplitTurnDownRight = icon(ParkSplitTurnDownRight)
export const PreviousEpisodeUnit = icon(SubtractSelectionOne)
export const NextEpisodeUnit = icon(SubtractSelection)
export const Sunny = icon(SunOne)
export const Switch = icon(ParkSwitch)
export const Tickets = icon(DataArrival)
export const Upload = icon(UploadTwo)
export const User = icon(ParkUser)
export const VipFilled = icon(VipOne, 'filled')
export const WarningFilled = icon(Attention, 'filled')
