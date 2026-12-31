namespace BikeRacerChampion
{
    public enum BikeId { CD70, CG125, GS150 }
    public enum GameMode { Chill, Escape }
    public enum GameState { Boot, NicknameEntry, Menu, Countdown, Playing, Paused, RunOver }
    public enum ToolKind { None, Spikes, Oil, Nitro, Decoy }
    public enum RunEndCause { Crash, OutOfFuel, Busted, Quit }
    public enum HazardType { Pothole, Manhole, SpeedBreaker, OilSlick }
    public enum CamMode { Chase, Handlebar, Action }
    public enum TrackId { ShahraheFaisal, DHA, AirportRoad, Saddar }
    public enum ToastKind { Info, Good, Warn, Bad }

    public static class Brand
    {
        public const string Title = "Bike Racer Champion";
        public const string Credit = "Game by HA Khan";
        public const string DevCredit = "Developed by HA Khan";
        public const string Slogan = "Karachi Roads. Challan Se Bacho. Champion Bano.";
    }
}
