import React, { useState, useEffect } from 'react';
import MissionMapPanel from '../panels/MissionMapPanel';
import WaypointSelectionPanel from '../panels/WaypointSelectionPanel';
import MissionListPanel from '../panels/MissionListPanel';
import DroneCamPanel from '../panels/DroneCamPanel';
import MissionDetailPanel from '../panels/MissionDetailPanel';
import { uavService, missionService } from '../../../services/api';
import useTelemetry from '../../../shared/hooks/useTelemetry';

export default function MissionPage() {
    const [isAddingMission, setIsAddingMission] = useState(false);
    // Shared state for waypoints between the map and the waypoint list
    const [waypoints, setWaypoints] = useState([]);
    // Per-waypoint metadata (altitude, action, etc.) keyed by waypoint id
    const [waypointsData, setWaypointsData] = useState({});

    // Drone list for UAV selection
    const [drones, setDrones] = useState([]);
    const [selectedUavId, setSelectedUavId] = useState(null);

    // Submission state
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [submitSuccess, setSubmitSuccess] = useState('');

    // Fetch drones on mount
    useEffect(() => {
        const fetchDrones = async () => {
            try {
                const data = await uavService.getMyUavsDropdown();
                if (data && data.length > 0) {
                    setDrones(data);
                    setSelectedUavId(data[0].id);
                }
            } catch (err) {
                console.error('Failed to fetch drones:', err);
            }
        };
        fetchDrones();
    }, []);

    // Telemetry — subscribe to all drone IDs
    const uavIds = drones.map(d => d.id);
    const { telemetry, positionHistory, homePositions } = useTelemetry(uavIds);

    // Get telemetry for the selected drone
    const selectedDroneObj = drones.find(d => d.id === selectedUavId) || null;
    const selectedTelemetry = selectedUavId ? telemetry[selectedUavId] : null;
    const selectedTrajectory = selectedUavId ? positionHistory[selectedUavId] : null;
    const selectedHome = selectedUavId ? homePositions[selectedUavId] : null;

    const handleAddWaypoint = (latlng) => {
        if (!isAddingMission) return;
        setWaypoints((prev) => [...prev, { id: prev.length + 1, lat: latlng.lat, lng: latlng.lng }]);
    };

    const handleWaypointDataChange = (id, field, value) => {
        setWaypointsData(prev => ({
            ...prev,
            [id]: { ...(prev[id] || { altitude: 150, action: 'hold', action_duration: 5 }), [field]: value }
        }));
    };

    const handleClearWaypoints = () => {
        setWaypoints([]);
        setWaypointsData({});
    };

    const handleCancelAddMission = () => {
        setIsAddingMission(false);
        handleClearWaypoints();
        setSubmitError('');
        setSubmitSuccess('');
    };

    const handleSubmitMission = async ({ missionName, timeMode, schedule, isRecurring, recurrenceUnit, recurrenceInterval, repeatTimes, endDate }) => {
        if (!selectedUavId) {
            setSubmitError('Please select a UAV');
            return;
        }
        if (waypoints.length === 0) {
            setSubmitError('Please add at least one waypoint');
            return;
        }

        setIsSubmitting(true);
        setSubmitError('');
        setSubmitSuccess('');

        try {
            // Build mission_raw waypoint array for the new backend contract.
            // Keep only fields accepted by backend/postman example.
            const waypointPayloads = waypoints.map((wp) => {
                const data = waypointsData[wp.id] || {};
                return {
                    frame: 3,
                    command: 16,
                    x: Math.round(Number(wp.lat) * 1e7),
                    y: Math.round(Number(wp.lng) * 1e7),
                    z: parseFloat(data.altitude) || 20
                };
            });

            const toRfc3339WithOffset = (dateInput) => {
                const date = dateInput ? new Date(dateInput) : new Date();
                const pad = (n) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
                const year = date.getFullYear();
                const month = pad(date.getMonth() + 1);
                const day = pad(date.getDate());
                const hours = pad(date.getHours());
                const minutes = pad(date.getMinutes());
                const seconds = pad(date.getSeconds());
                const offsetMinutes = -date.getTimezoneOffset();
                const sign = offsetMinutes >= 0 ? '+' : '-';
                const offsetH = pad(Math.floor(Math.abs(offsetMinutes) / 60));
                const offsetM = pad(Math.abs(offsetMinutes) % 60);
                return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetH}:${offsetM}`;
            };

            const missionData = {
                name: (missionName || '').trim() || 'New Mission',
                scheduled_at: toRfc3339WithOffset(timeMode === 'Now' ? new Date() : schedule),
                schedule_type: isRecurring ? (recurrenceUnit || 'daily') : 'once',
                takeoff_altitude: waypointPayloads[0]?.z || 20,
                rtl_after_mission: true,
                waypoints: waypointPayloads
            };

            if (isRecurring && recurrenceUnit === 'daily') {
                missionData.repeat_times = (repeatTimes || []).filter(Boolean);
                if (endDate) {
                    missionData.end_date = endDate;
                }
            }

            console.log('[Mission] Registering mission:', missionData);
            const result = await missionService.registerMission(missionData);
            console.log('[Mission] Registration result:', result);

            setSubmitSuccess('Mission registered successfully!');
            // Reset after a short delay
            setTimeout(() => {
                handleCancelAddMission();
            }, 1500);

        } catch (err) {
            console.error('[Mission] Registration failed:', err);
            setSubmitError(err.message || 'Failed to register mission');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div
            className="p-[28px] flex flex-row gap-[28px] w-full h-[calc(100vh-104px)] overflow-hidden"
            style={{ backgroundImage: `url('/src/assets/img_background.png')`, backgroundSize: 'cover', backgroundPosition: 'center' }}
        >
            {/* Left Column - Map Area & Mission Detail */}
            <div className="flex-1 flex flex-col gap-[28px] min-w-0">
                <div className="flex-1 rounded-[24px] border border-[#2a3240] overflow-hidden shadow-lg relative bg-[#181d25]">
                    <MissionMapPanel
                        waypoints={waypoints}
                        onAddWaypoint={handleAddWaypoint}
                        isViewMode={!isAddingMission}
                        telemetry={selectedTelemetry}
                        trajectory={selectedTrajectory}
                        homePosition={selectedHome}
                    />
                </div>
            </div>

            {/* Right Column - Controls & Lists */}
            <div className="w-[440px] shrink-0 flex flex-col gap-[28px]">
                {isAddingMission ? (
                    <>
                        {/* Waypoint Selection Form */}
                        <div className="flex-1 bg-[#27313D] rounded-[24px] border border-[#2a3240] overflow-hidden shadow-lg min-h-0">
                            <WaypointSelectionPanel
                                waypoints={waypoints}
                                waypointsData={waypointsData}
                                onWaypointDataChange={handleWaypointDataChange}
                                onCancel={handleCancelAddMission}
                            />
                        </div>
                        {/* Mission Detail Panel */}
                        <div className="h-[480px] shrink-0 rounded-[24px] border border-[#2a3240] overflow-hidden shadow-lg">
                            <MissionDetailPanel
                                waypointsCount={waypoints.length}
                                onClearWaypoints={handleClearWaypoints}
                                drones={drones}
                                selectedUavId={selectedUavId}
                                onSelectUav={setSelectedUavId}
                                onSubmit={handleSubmitMission}
                                isSubmitting={isSubmitting}
                                submitError={submitError}
                                submitSuccess={submitSuccess}
                            />
                        </div>
                    </>
                ) : (
                    <>
                        {/* Drone Cam View */}
                        <div className="h-[280px] shrink-0 rounded-[24px] overflow-hidden">
                            <DroneCamPanel />
                        </div>
                        {/* Mission List */}
                        <div className="flex-1 bg-[#27313D] rounded-[24px] border border-[#2a3240] overflow-hidden shadow-lg min-h-0">
                            <MissionListPanel onAddMission={() => setIsAddingMission(true)} />
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
