IF OBJECT_ID('dbo.Notification','U') IS NULL
  CREATE TABLE dbo.Notification (ProjectId int REFERENCES dbo.Project(Id), BuildId int CHECK (BuildId>0), UNIQUE(ProjectId,BuildId));
IF OBJECT_ID('dbo.RoleMapping','U') IS NULL
  CREATE TABLE dbo.RoleMapping (ProjectId int REFERENCES dbo.Project(Id), AccessLevel int CHECK (AccessLevel BETWEEN 1 AND 4));
