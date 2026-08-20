import { ChevronLeftRounded, ChevronRightRounded } from '@mui/icons-material'
import {
  Box,
  Button,
  ButtonGroup,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material'
import { useTranslation } from 'react-i18next'

import type { TrafficSelectionState } from '@/hooks/use-traffic-selection'

const RANGE_CONTROL_HEIGHT = 40

const SX_RANGE_PICKER: React.ComponentProps<typeof TextField>['sx'] = {
  minWidth: 180,
  '& .MuiInputBase-root': {
    height: RANGE_CONTROL_HEIGHT,
  },
}

const SX_RANGE_PICKER_GROUP: React.ComponentProps<typeof Box>['sx'] = {
  display: 'flex',
  alignItems: 'stretch',
  '& .MuiButtonGroup-root': {
    flexShrink: 0,
  },
  '& .MuiButtonGroup-grouped': {
    minWidth: 40,
    px: 0,
    height: RANGE_CONTROL_HEIGHT,
  },
  '& .MuiOutlinedInput-root': {
    height: RANGE_CONTROL_HEIGHT,
    borderRadius: 0,
  },
  '& .MuiOutlinedInput-notchedOutline': {
    borderLeftWidth: 0,
    borderRightWidth: 0,
  },
}

const RangeArrowPicker = ({
  type,
  value,
  onChange,
  onPrevious,
  onNext,
  previousLabel,
  nextLabel,
}: {
  type: 'week' | 'month'
  value: string
  onChange: (value: string) => void
  onPrevious: () => void
  onNext: () => void
  previousLabel: string
  nextLabel: string
}) => (
  <Box sx={SX_RANGE_PICKER_GROUP}>
    <ButtonGroup variant="outlined" size="small">
      <Button onClick={onPrevious} aria-label={previousLabel}>
        <ChevronLeftRounded fontSize="small" />
      </Button>
    </ButtonGroup>
    <TextField
      size="small"
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      sx={SX_RANGE_PICKER}
    />
    <ButtonGroup variant="outlined" size="small">
      <Button onClick={onNext} aria-label={nextLabel}>
        <ChevronRightRounded fontSize="small" />
      </Button>
    </ButtonGroup>
  </Box>
)

export const TrafficSelectionControls = ({
  controls,
}: {
  controls: TrafficSelectionState
}) => {
  const { t } = useTranslation()

  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 1.5,
        mb: 2,
        px: 1,
        alignItems: 'center',
      }}
    >
      <ToggleButtonGroup
        size="small"
        color="primary"
        exclusive
        value={controls.scope}
        onChange={(_, value) => controls.handleScopeChange(value)}
      >
        <ToggleButton value="total">
          {t('traffic.components.scope.total')}
        </ToggleButton>
        <ToggleButton value="range">
          {t('traffic.components.scope.range')}
        </ToggleButton>
        <ToggleButton value="day">
          {t('traffic.components.scope.day')}
        </ToggleButton>
      </ToggleButtonGroup>

      {controls.scope === 'range' ? (
        <>
          <ToggleButtonGroup
            size="small"
            color="primary"
            exclusive
            value={controls.rangeShortcut}
            onChange={(_, value) => controls.handleRangeShortcutChange(value)}
          >
            <ToggleButton value="week">
              {t('traffic.components.shortcuts.week')}
            </ToggleButton>
            <ToggleButton value="month">
              {t('traffic.components.shortcuts.month')}
            </ToggleButton>
            <ToggleButton value="custom">
              {t('traffic.components.shortcuts.custom')}
            </ToggleButton>
          </ToggleButtonGroup>

          {controls.rangeShortcut === 'week' ? (
            <RangeArrowPicker
              type="week"
              value={controls.selectedWeek}
              onChange={controls.setSelectedWeek}
              onPrevious={() => controls.shiftWeek(-1)}
              onNext={() => controls.shiftWeek(1)}
              previousLabel={t('traffic.components.navigator.previousWeek')}
              nextLabel={t('traffic.components.navigator.nextWeek')}
            />
          ) : null}

          {controls.rangeShortcut === 'month' ? (
            <RangeArrowPicker
              type="month"
              value={controls.selectedMonth}
              onChange={controls.setSelectedMonth}
              onPrevious={() => controls.shiftMonth(-1)}
              onNext={() => controls.shiftMonth(1)}
              previousLabel={t('traffic.components.navigator.previousMonth')}
              nextLabel={t('traffic.components.navigator.nextMonth')}
            />
          ) : null}

          {controls.rangeShortcut === 'custom' ? (
            <>
              <TextField
                size="small"
                type="date"
                label={t('traffic.components.rangeStart')}
                value={controls.rangeStartDate}
                onChange={(e) =>
                  controls.updateCustomRangeStart(e.target.value)
                }
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: {
                    max: controls.rangeEndDate || undefined,
                  },
                }}
                sx={{ minWidth: 170 }}
              />
              <TextField
                size="small"
                type="date"
                label={t('traffic.components.rangeEnd')}
                value={controls.rangeEndDate}
                onChange={(e) => controls.updateCustomRangeEnd(e.target.value)}
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: {
                    min: controls.rangeStartDate || undefined,
                  },
                }}
                sx={{ minWidth: 170 }}
              />
            </>
          ) : null}
        </>
      ) : null}

      {controls.scope === 'day' ? (
        <TextField
          size="small"
          type="date"
          label={t('traffic.components.singleDate')}
          value={controls.selectedDate}
          onChange={(e) => controls.setSelectedDate(e.target.value)}
          slotProps={{
            inputLabel: { shrink: true },
          }}
          sx={{ minWidth: 170 }}
        />
      ) : null}
    </Box>
  )
}
